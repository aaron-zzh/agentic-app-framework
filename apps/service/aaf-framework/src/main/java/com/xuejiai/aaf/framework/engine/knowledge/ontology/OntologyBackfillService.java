package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.BackfillRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.CandidateRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.EntityTypeRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.RelationTypeRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.SynonymRow;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.RelationCandidateTarget;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.RelationConstraint;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 本体回填：把实例层收敛到当前项表状态（design"回填"a-k），是当前状态的纯函数，重复执行结果不变（AC-16）。
 *
 * <p>一次回填为一个事务：先锁本体行，再锁回填行，按步骤改写实体与事实，写投影 outbox 并推进水位，最后置回填为 SUCCEEDED、APPROVED 提案为
 * APPLIED。PostgreSQL 检索在提交前读到完整旧状态、提交后整体切换；Neo4j 图通道在 outbox 追平前按投影就绪判断降级。失败时事务回滚，另起事务把回填置为 FAILED
 * 并记录错误，异常继续抛出由任务队列重试。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OntologyBackfillService {

    public static final String PENDING = "PENDING";
    public static final String RUNNING = "RUNNING";
    public static final String SUCCEEDED = "SUCCEEDED";
    public static final String FAILED = "FAILED";

    private static final String PROMOTED = "PROMOTED";
    private static final String MAPPED = "MAPPED";

    private final OntologyStore store;
    private final TrustedKnowledgeStore knowledgeStore;
    private final TransactionTemplate transactionTemplate;

    /** 回填影响计数，写入 {@code ai_knowledge_ontology_backfill.affected}。 */
    public record Affected(
            int reclassifiedEntities,
            int mergedEntities,
            int refactoredFacts,
            int mergedFacts,
            int unclassifiedFacts) {}

    /** 执行结果；回填此前已成功时 skipped 为 true，affected 为空。 */
    public record BackfillResult(
            UUID backfillId,
            String status,
            boolean skipped,
            Affected affected,
            int appliedProposals) {}

    /** 执行一次回填；已 SUCCEEDED 的回填直接返回。 */
    public BackfillResult execute(UUID backfillId) {
        Objects.requireNonNull(backfillId, "backfillId");
        var started = transactionTemplate.execute(status -> start(backfillId));
        if (started == null) {
            return new BackfillResult(backfillId, SUCCEEDED, true, null, 0);
        }
        try {
            return transactionTemplate.execute(status -> converge(started));
        } catch (RuntimeException failure) {
            transactionTemplate.executeWithoutResult(status -> markFailed(backfillId, failure));
            log.warn(
                    "[OntologyBackfill] 回填失败: knowledgeBaseId={}, backfillId={}, triggerKey={}",
                    started.knowledgeBaseId(),
                    backfillId,
                    started.triggerKey(),
                    failure);
            throw failure;
        }
    }

    /** 置为 RUNNING 并累加 attempt；已 SUCCEEDED 时返回 null。 */
    private BackfillRow start(UUID backfillId) {
        var backfill =
                store.lockBackfill(backfillId)
                        .orElseThrow(() -> new IllegalStateException("本体回填不存在: " + backfillId));
        if (SUCCEEDED.equals(backfill.status())) {
            return null;
        }
        store.updateBackfillStatus(backfillId, RUNNING, null, null);
        return backfill;
    }

    private void markFailed(UUID backfillId, RuntimeException failure) {
        var backfill = store.lockBackfill(backfillId).orElse(null);
        if (backfill == null || SUCCEEDED.equals(backfill.status())) {
            return;
        }
        var message = failure.getMessage();
        store.updateBackfillStatus(
                backfillId,
                FAILED,
                null,
                message == null || message.isBlank() ? failure.getClass().getName() : message);
    }

    // ------------------------------------------------------------------ 收敛事务

    private BackfillResult converge(BackfillRow backfill) {
        var knowledgeBaseId = backfill.knowledgeBaseId();
        var lock = store.lock(knowledgeBaseId);
        var current =
                store.lockBackfill(backfill.id())
                        .orElseThrow(() -> new IllegalStateException("本体回填不存在: " + backfill.id()));
        if (SUCCEEDED.equals(current.status())) {
            // 重复投递的任务在锁外排队，前一次已完成收敛
            return new BackfillResult(backfill.id(), SUCCEEDED, true, null, 0);
        }
        var entityRows = store.findEntityTypes(knowledgeBaseId);
        var relationRows = store.findRelationTypes(knowledgeBaseId);
        var snapshot =
                OntologyStore.buildSnapshot(
                        knowledgeBaseId,
                        lock.currentVersionId(),
                        lock.currentVersionNo(),
                        entityRows,
                        relationRows);
        var entityRedirects =
                OntologyRedirectResolver.resolve(
                        entityRows,
                        EntityTypeRow::id,
                        EntityTypeRow::status,
                        EntityTypeRow::redirectToId);
        var relationRedirects =
                OntologyRedirectResolver.resolve(
                        relationRows,
                        RelationTypeRow::id,
                        RelationTypeRow::status,
                        RelationTypeRow::redirectToId);
        var activeEntities = new HashSet<UUID>();
        entityRows.stream()
                .filter(row -> OntologyStore.ACTIVE.equals(row.status()))
                .forEach(row -> activeEntities.add(row.id()));
        var relationById = new HashMap<UUID, RelationTypeRow>();
        relationRows.forEach(row -> relationById.put(row.id(), row));

        // a、b：实体类型重定向与候选转正
        var typeRedirects = new LinkedHashMap<UUID, UUID>();
        entityRedirects.forEach(
                (source, target) ->
                        typeRedirects.put(
                                source,
                                Objects.requireNonNull(target, "实体类型重定向未指向生效项: " + source)));
        var typeCandidateTargets = new LinkedHashMap<UUID, UUID>();
        for (var candidate : terminalCandidates(knowledgeBaseId, OntologyStore.ENTITY_TYPE)) {
            var target = activeEntity(terminalTarget(candidate), activeEntities, typeRedirects);
            if (target != null) {
                typeCandidateTargets.put(candidate.id(), target);
            }
        }
        var retyped =
                knowledgeStore.retypeEntities(knowledgeBaseId, typeCandidateTargets, typeRedirects);

        // c：实体键重算与合并
        var merges = knowledgeStore.convergeEntityKeys(knowledgeBaseId, retyped);
        // j2：AAF-130 社区失效挂点。merges 中实体在已发布代际所属社区及其上层置 STALE，并写 community_stale_at，与本事务同提交
        knowledgeStore.markMergedEntityCommunitiesStale(knowledgeBaseId, merges);

        // d：事实改指向幸存实体
        var changedFacts =
                new LinkedHashSet<UUID>(knowledgeStore.repointMergedEntityFacts(knowledgeBaseId));

        // e：关系类型重定向（合并 → 目标关系；删除 → 未归类）
        var relationTargets = new LinkedHashMap<UUID, UUID>();
        var retiredRelations = new LinkedHashSet<UUID>();
        relationRedirects.forEach(
                (source, target) -> {
                    if (target == null) {
                        retiredRelations.add(source);
                    } else {
                        relationTargets.put(source, target);
                    }
                });
        changedFacts.addAll(knowledgeStore.redirectRelations(knowledgeBaseId, relationTargets));
        var unclassified =
                new LinkedHashSet<UUID>(
                        knowledgeStore.unclassifyRelations(knowledgeBaseId, retiredRelations));
        changedFacts.addAll(unclassified);

        // f：未归类事实按已终结关系候选转正
        changedFacts.addAll(
                knowledgeStore.classifyCandidateFacts(
                        knowledgeBaseId,
                        relationCandidateTargets(
                                knowledgeBaseId, relationById, relationRedirects)));

        // g：不满足当前约束的已归类事实降为未归类
        var declassified =
                knowledgeStore.declassifyViolations(knowledgeBaseId, constraints(snapshot));
        unclassified.addAll(declassified);
        changedFacts.addAll(declassified);

        // h：对称关系排序
        var symmetric = new LinkedHashSet<UUID>();
        snapshot.relationTypes().stream()
                .filter(RelationTypeDef::symmetric)
                .forEach(type -> symmetric.add(type.id()));
        changedFacts.addAll(knowledgeStore.orderSymmetricFacts(knowledgeBaseId, symmetric));

        // i：事实键重算与合并
        var keys = knowledgeStore.convergeFactKeys(knowledgeBaseId, changedFacts);

        // j：投影（受影响事实、被删除的败者、类型被改写实体的事实、本版本变更项的事实）
        var projected = new LinkedHashSet<UUID>(changedFacts);
        var touchedEntities = new LinkedHashSet<UUID>(retyped);
        merges.forEach(merge -> touchedEntities.add(merge.survivorId()));
        projected.addAll(
                knowledgeStore.classifiedFactIdsReferencing(
                        knowledgeBaseId,
                        touchedEntities,
                        changedEntityTypes(entityRows, backfill.targetVersionNo()),
                        changedRelationTypes(relationRows, backfill.targetVersionNo())));
        var watermark =
                knowledgeStore.enqueueFactProjection(knowledgeBaseId, projected, backfill.id());

        // k：回填完成，已通过提案置为 APPLIED
        var affected =
                new Affected(
                        retyped.size(),
                        merges.size(),
                        changedFacts.size(),
                        keys.mergedFactIds().size(),
                        unclassified.size());
        store.updateBackfillStatus(
                backfill.id(), SUCCEEDED, JsonUtils.toJsonString(affected), null);
        var applied = store.applyApprovedProposals(knowledgeBaseId);
        log.info(
                "[OntologyBackfill] 回填完成: knowledgeBaseId={}, backfillId={}, triggerKey={}, versionNo={}, affected={}, projected={}, watermark={}, appliedProposals={}",
                knowledgeBaseId,
                backfill.id(),
                backfill.triggerKey(),
                lock.currentVersionNo(),
                affected,
                projected.size(),
                watermark,
                applied);
        return new BackfillResult(backfill.id(), SUCCEEDED, false, affected, applied);
    }

    // ------------------------------------------------------------------ 目标解析

    private List<CandidateRow> terminalCandidates(Long knowledgeBaseId, String kind) {
        var candidates = new ArrayList<CandidateRow>();
        candidates.addAll(store.findCandidates(knowledgeBaseId, kind, PROMOTED));
        candidates.addAll(store.findCandidates(knowledgeBaseId, kind, MAPPED));
        return candidates;
    }

    private static UUID terminalTarget(CandidateRow candidate) {
        return PROMOTED.equals(candidate.status())
                ? candidate.promotedItemId()
                : candidate.mappedTargetId();
    }

    /** 候选目标可能在映射后被合并或删除：沿重定向解析到生效实体类型。 */
    private static UUID activeEntity(
            UUID id, Set<UUID> activeEntities, Map<UUID, UUID> typeRedirects) {
        if (id == null) {
            return null;
        }
        return activeEntities.contains(id) ? id : typeRedirects.get(id);
    }

    /**
     * 已终结关系候选的转正目标：目标沿重定向解析，已删除的跳过（事实保持未归类）。MAPPED 候选的写法若登记为目标关系的反向同义词（{@code inverse =
     * TRUE}），转正时交换主客体（目标对称时不交换），与入库时 {@link FactRelationNormalizer} 的方向规则一致；PROMOTED
     * 候选即目标本身的写法，不反向。
     */
    private List<RelationCandidateTarget> relationCandidateTargets(
            Long knowledgeBaseId,
            Map<UUID, RelationTypeRow> relationById,
            Map<UUID, UUID> relationRedirects) {
        var synonyms = new HashMap<String, SynonymRow>();
        store.findSynonyms(knowledgeBaseId, OntologyStore.RELATION_TYPE)
                .forEach(synonym -> synonyms.put(synonym.normalizedText(), synonym));
        var targets = new ArrayList<RelationCandidateTarget>();
        for (var candidate : terminalCandidates(knowledgeBaseId, OntologyStore.RELATION_TYPE)) {
            var target = activeRelation(terminalTarget(candidate), relationById, relationRedirects);
            if (target == null) {
                continue;
            }
            var inverse = false;
            if (MAPPED.equals(candidate.status())) {
                var synonym = synonyms.get(candidate.normalizedName());
                inverse =
                        synonym != null
                                && synonym.inverse()
                                && target.equals(
                                        activeRelation(
                                                synonym.targetId(),
                                                relationById,
                                                relationRedirects));
            }
            var symmetric = relationById.get(target).symmetric();
            targets.add(
                    new RelationCandidateTarget(
                            candidate.id(), target, inverse, inverse && !symmetric));
        }
        return targets;
    }

    private static UUID activeRelation(
            UUID id, Map<UUID, RelationTypeRow> relationById, Map<UUID, UUID> relationRedirects) {
        if (id == null || !relationById.containsKey(id)) {
            return null;
        }
        return OntologyStore.ACTIVE.equals(relationById.get(id).status())
                ? id
                : relationRedirects.get(id);
    }

    /** 有限制的生效关系类型的约束；主客体类型集合按快照展开后代并换成类型 ID。 */
    private static List<RelationConstraint> constraints(OntologySnapshot snapshot) {
        var constraints = new ArrayList<RelationConstraint>();
        for (var relation : snapshot.relationTypes()) {
            if (relation.subjectTypeCodes().isEmpty()
                    && relation.objectTypeCodes().isEmpty()
                    && relation.allowsEntityObject()
                    && relation.allowsLiteralObject()) {
                continue;
            }
            constraints.add(
                    new RelationConstraint(
                            relation.id(),
                            typeIdsWithDescendants(snapshot, relation.subjectTypeCodes()),
                            typeIdsWithDescendants(snapshot, relation.objectTypeCodes()),
                            relation.allowsEntityObject(),
                            relation.allowsLiteralObject()));
        }
        return constraints;
    }

    private static Set<UUID> typeIdsWithDescendants(OntologySnapshot snapshot, Set<String> codes) {
        var ids = new LinkedHashSet<UUID>();
        for (var code : codes) {
            for (var descendant : snapshot.withDescendants(code)) {
                snapshot.entityType(descendant).ifPresent(type -> ids.add(type.id()));
            }
        }
        return ids;
    }

    /** 本次目标版本改动过的生效实体类型（重命名、调整父类型等），其事实需重投影显示名与类型属性。 */
    private static Set<UUID> changedEntityTypes(List<EntityTypeRow> rows, int versionNo) {
        var ids = new LinkedHashSet<UUID>();
        rows.stream()
                .filter(row -> OntologyStore.ACTIVE.equals(row.status()))
                .filter(row -> row.changedVersionNo() == versionNo)
                .forEach(row -> ids.add(row.id()));
        return ids;
    }

    private static Set<UUID> changedRelationTypes(List<RelationTypeRow> rows, int versionNo) {
        var ids = new LinkedHashSet<UUID>();
        rows.stream()
                .filter(row -> OntologyStore.ACTIVE.equals(row.status()))
                .filter(row -> row.changedVersionNo() == versionNo)
                .forEach(row -> ids.add(row.id()));
        return ids;
    }
}
