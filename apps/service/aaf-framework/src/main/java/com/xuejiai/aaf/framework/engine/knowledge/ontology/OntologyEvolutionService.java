package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyPromotionRule.CodeDecision;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyPromotionRule.ItemRef;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyPromotionRule.Outcome;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyPromotionRule.Thresholds;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.CandidateRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.EntityTypeRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.NewProposal;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.OntologyLock;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.RelationTypeDraft;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.RelationTypeRow;
import com.xuejiai.aaf.framework.task.queue.AsyncTaskMessage;
import com.xuejiai.aaf.framework.task.queue.TaskQueue;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 本体演进：发布提交后按知识库串行执行，聚合 OBSERVING 候选的实时计数，按阈值自动生效、过期或因容量 / 编码冲突阻止生效。
 *
 * <p>一次演进在一个事务内完成，先锁本体行；有新生效项时只生成一个 {@code CANDIDATE_PROMOTED} 版本，为带疑似目标的新项生成
 * SYSTEM 合并提案，并登记回填（{@code version:{no}}）、提交后投递回填任务。不调用模型，不写本体向量（异步任务没有付费人上下文，由下一次归一按需补齐）。
 * 自动生效只新增项，不改动已有项；关系类型生效时不加主客体约束，允许实体与字面量客体，不对称、无反向名称。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OntologyEvolutionService {

    public static final String TASK_TYPE = "KNOWLEDGE_ONTOLOGY_EVOLVE";
    private static final String TASK_ID_PREFIX = "knowledge-ontology-evolve:";

    static final String BLOCKED_CAPACITY = "CAPACITY";
    static final String BLOCKED_CODE_CONFLICT = "CODE_CONFLICT";

    private static final String OBSERVING = "OBSERVING";
    private static final String AUTO = "AUTO";
    private static final int MAX_REASON_LENGTH = 1000;

    private final OntologyStore store;
    private final OntologyProperties properties;
    private final TaskQueue taskQueue;
    private final OntologyBackfillQueue backfillQueue;

    /** EVOLVE 任务载荷；runId 为触发演进的发布代际，仅用于任务去重。 */
    public record EvolvePayload(Long knowledgeBaseId, UUID runId) {}

    /** 演进结果摘要；没有新生效项时 versionId 为空。 */
    public record EvolutionResult(
            int promoted,
            int mapped,
            int expired,
            int blocked,
            int proposals,
            UUID versionId,
            UUID backfillId) {}

    /**
     * 发布事务内调用：提交后投递 EVOLVE；run 冻结的本体版本落后于当前版本时登记追平回填（{@code run:{runId}}，目标为当前版本）并在提交后投递。
     *
     * <p>run 写入的实例按冻结快照归类，期间生成的新版本对这些实例的回填可能早于实例写入执行，追平回填把它们收敛到当前本体。
     *
     * @param frozen run 冻结的本体快照
     */
    public void afterPublish(Long knowledgeBaseId, UUID runId, OntologySnapshot frozen) {
        Objects.requireNonNull(frozen, "入库代际未冻结本体快照");
        enqueueAfterCommit(knowledgeBaseId, runId);
        var current = store.currentVersion(knowledgeBaseId);
        if (current.versionNo() <= frozen.versionNo()) {
            return;
        }
        store.registerBackfill(knowledgeBaseId, current.versionId(), "run:" + runId)
                .ifPresent(
                        backfillId -> {
                            log.info(
                                    "[OntologyEvolution] 登记追平回填: knowledgeBaseId={}, runId={}, runVersionNo={}, currentVersionNo={}",
                                    knowledgeBaseId,
                                    runId,
                                    frozen.versionNo(),
                                    current.versionNo());
                            backfillQueue.enqueueAfterCommit(knowledgeBaseId, backfillId);
                        });
    }

    /**
     * 当前事务提交后投递 EVOLVE。任务 ID 按知识库与发布代际生成：任务 inbox 对已完成的任务 ID 不再执行，按知识库固定 ID 会让后续发布无法再触发演进；同一代际重复发布
     * （代际复用路径）共用一个任务 ID。投递失败只告警，不影响已提交的发布，下一次发布会再次触发演进。
     */
    private void enqueueAfterCommit(Long knowledgeBaseId, UUID runId) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            throw new IllegalStateException("本体演进投递必须在事务中执行");
        }
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        enqueue(knowledgeBaseId, runId);
                    }
                });
    }

    public static String taskId(Long knowledgeBaseId, UUID runId) {
        return TASK_ID_PREFIX + knowledgeBaseId + ":" + runId;
    }

    private void enqueue(Long knowledgeBaseId, UUID runId) {
        try {
            taskQueue.enqueue(
                    new AsyncTaskMessage(
                            taskId(knowledgeBaseId, runId),
                            TASK_TYPE,
                            JsonUtils.toJsonString(new EvolvePayload(knowledgeBaseId, runId)),
                            5,
                            3,
                            0,
                            LocalDateTime.now(),
                            null));
        } catch (RuntimeException ex) {
            log.warn(
                    "[OntologyEvolution] 演进任务投递失败: knowledgeBaseId={}, runId={}",
                    knowledgeBaseId,
                    runId,
                    ex);
        }
    }

    /** 执行一次演进。幂等：重复执行时已终结的候选不再参与，未达阈值的候选结果不变。 */
    @Transactional
    public EvolutionResult evolve(Long knowledgeBaseId) {
        var lock = store.lock(knowledgeBaseId);
        var thresholds = Thresholds.of(properties, lock.settingsJson());
        var state =
                new State(
                        store.findEntityTypes(knowledgeBaseId),
                        store.findRelationTypes(knowledgeBaseId));
        var publishedDocuments = store.countPublishedDocuments(knowledgeBaseId);
        var promoted = new ArrayList<Promoted>();
        int mapped = 0;
        int expired = 0;
        int blocked = 0;
        for (var counts : store.findObservingCandidateCounts(knowledgeBaseId)) {
            var candidate = counts.candidate();
            var entity = OntologyStore.ENTITY_TYPE.equals(candidate.kind());
            var outcome =
                    OntologyPromotionRule.evaluate(
                            counts.occurrences(),
                            counts.documents(),
                            counts.pendingSupport(),
                            counts.firstRunFinished(),
                            publishedDocuments,
                            thresholds,
                            state.hasCapacity(entity));
            switch (outcome) {
                case EXPIRE -> {
                    store.updateCandidateStatus(
                            knowledgeBaseId, candidate.id(), "EXPIRED", null, null, null);
                    expired++;
                }
                case OBSERVE -> markBlocked(knowledgeBaseId, candidate, null);
                case PROMOTE, BLOCKED_CAPACITY -> {
                    var decision =
                            OntologyPromotionRule.resolveCode(
                                    candidate.kind(),
                                    candidate.codeSuggestion(),
                                    candidate.normalizedName(),
                                    state.codes(entity));
                    switch (decision) {
                        case CodeDecision.MapTo mapTo -> {
                            store.updateCandidateStatus(
                                    knowledgeBaseId,
                                    candidate.id(),
                                    "MAPPED",
                                    mapTo.itemId(),
                                    null,
                                    null);
                            mapped++;
                        }
                        case CodeDecision.Conflict conflict -> {
                            markBlocked(knowledgeBaseId, candidate, BLOCKED_CODE_CONFLICT);
                            blocked++;
                        }
                        case CodeDecision.Use use when outcome == Outcome.BLOCKED_CAPACITY -> {
                            markBlocked(knowledgeBaseId, candidate, BLOCKED_CAPACITY);
                            blocked++;
                        }
                        case CodeDecision.Use use ->
                                promoted.add(promote(lock, state, candidate, use.code()));
                    }
                }
            }
        }
        if (promoted.isEmpty()) {
            if (mapped + expired + blocked > 0) {
                log.info(
                        "[OntologyEvolution] 无新生效项: knowledgeBaseId={}, mapped={}, expired={}, blocked={}",
                        knowledgeBaseId,
                        mapped,
                        expired,
                        blocked);
            }
            return new EvolutionResult(0, mapped, expired, blocked, 0, null, null);
        }

        var snapshot =
                store.createVersion(
                        lock,
                        "CANDIDATE_PROMOTED",
                        promoted.size() == 1 ? promoted.getFirst().candidate().id() : null,
                        changeSummary(promoted));
        var proposals = 0;
        for (var item : promoted) {
            if (proposeMerge(knowledgeBaseId, state, item, snapshot)) {
                proposals++;
            }
        }
        var backfillId =
                store.registerBackfill(
                                knowledgeBaseId,
                                snapshot.versionId(),
                                "version:" + snapshot.versionNo())
                        .orElse(null);
        if (backfillId != null) {
            backfillQueue.enqueueAfterCommit(knowledgeBaseId, backfillId);
        }
        log.info(
                "[OntologyEvolution] 候选生效: knowledgeBaseId={}, versionNo={}, promoted={}, mapped={}, expired={}, blocked={}, proposals={}",
                knowledgeBaseId,
                snapshot.versionNo(),
                promoted.size(),
                mapped,
                expired,
                blocked,
                proposals);
        return new EvolutionResult(
                promoted.size(),
                mapped,
                expired,
                blocked,
                proposals,
                snapshot.versionId(),
                backfillId);
    }

    // ------------------------------------------------------------------ 生效

    private Promoted promote(OntologyLock lock, State state, CandidateRow candidate, String code) {
        UUID itemId;
        if (OntologyStore.ENTITY_TYPE.equals(candidate.kind())) {
            var parent = placeParent(candidate.parentTypeId(), state.entityById);
            itemId =
                    store.insertEntityType(
                            lock,
                            code,
                            candidate.displayName(),
                            candidate.definition(),
                            parent == null ? null : parent.id(),
                            parent == null ? 1 : parent.depth() + 1,
                            AUTO);
            state.activeEntities++;
            state.entityCodes.put(code, new ItemRef(itemId, true));
        } else {
            itemId =
                    store.insertRelationType(
                            lock,
                            new RelationTypeDraft(
                                    code,
                                    candidate.displayName(),
                                    candidate.definition(),
                                    true,
                                    true,
                                    false,
                                    null,
                                    Set.of(),
                                    Set.of()),
                            AUTO);
            state.activeRelations++;
            state.relationCodes.put(code, new ItemRef(itemId, true));
        }
        state.createdIds.add(itemId);
        store.updateCandidateStatus(
                lock.knowledgeBaseId(), candidate.id(), "PROMOTED", null, itemId, null);
        return new Promoted(candidate, itemId, code);
    }

    /**
     * 新实体类型的父类型：取候选建议的父类型并沿重定向链解析到生效项；受保护类型（OTHER）不能作父类型，深度超过上限时提升到允许深度内最近的祖先，均不满足时作为根类型。
     */
    static EntityTypeRow placeParent(UUID parentTypeId, Map<UUID, EntityTypeRow> entityById) {
        var parent = activeEntity(parentTypeId, entityById);
        while (parent != null
                && (parent.protectedType() || parent.depth() + 1 > OntologyHierarchy.MAX_DEPTH)) {
            parent = parent.parentId() == null ? null : entityById.get(parent.parentId());
        }
        return parent;
    }

    private static EntityTypeRow activeEntity(UUID id, Map<UUID, EntityTypeRow> entityById) {
        var visited = new HashSet<UUID>();
        var current = id == null ? null : entityById.get(id);
        while (current != null && !OntologyStore.ACTIVE.equals(current.status())) {
            if (!visited.add(current.id()) || current.redirectToId() == null) {
                return null;
            }
            current = entityById.get(current.redirectToId());
        }
        return current;
    }

    private static RelationTypeRow activeRelation(
            UUID id, Map<UUID, RelationTypeRow> relationById) {
        var visited = new HashSet<UUID>();
        var current = id == null ? null : relationById.get(id);
        while (current != null && !OntologyStore.ACTIVE.equals(current.status())) {
            if (!visited.add(current.id()) || current.redirectToId() == null) {
                return null;
            }
            current = relationById.get(current.redirectToId());
        }
        return current;
    }

    /** 只在原因变化时写回，避免每次演进都改写未变化的候选。 */
    private void markBlocked(Long knowledgeBaseId, CandidateRow candidate, String reason) {
        if (Objects.equals(candidate.blockedReason(), reason)) {
            return;
        }
        store.updateCandidateStatus(knowledgeBaseId, candidate.id(), OBSERVING, null, null, reason);
    }

    // ------------------------------------------------------------------ 系统合并提案

    /** 新生效项带疑似目标时生成 SYSTEM 合并提案（新项 → 疑似目标）；目标已不是同 kind 生效项时跳过。 */
    private boolean proposeMerge(
            Long knowledgeBaseId, State state, Promoted item, OntologySnapshot snapshot) {
        var candidate = item.candidate();
        if (candidate.suspectTargetId() == null) {
            return false;
        }
        var targetId = resolveSuspect(knowledgeBaseId, state, candidate);
        if (targetId == null || targetId.equals(item.itemId())) {
            log.info(
                    "[OntologyEvolution] 疑似目标已不是生效项，不生成合并提案: knowledgeBaseId={}, candidateId={}, suspectTargetId={}",
                    knowledgeBaseId,
                    candidate.id(),
                    candidate.suspectTargetId());
            return false;
        }
        var payload = new LinkedHashMap<String, Object>();
        payload.put("candidateId", candidate.id());
        payload.put("sourceCode", item.code());
        var reason =
                "自动生效的「%s」（%s）与已有项疑似重复，由候选归一的同义判断（SUSPECT）提出合并"
                        .formatted(candidate.displayName(), item.code());
        store.insertProposal(
                knowledgeBaseId,
                new NewProposal(
                        "MERGE",
                        candidate.kind(),
                        item.itemId(),
                        targetId,
                        JsonUtils.toJsonString(payload),
                        reason.length() <= MAX_REASON_LENGTH
                                ? reason
                                : reason.substring(0, MAX_REASON_LENGTH),
                        store.candidateImpactJson(
                                knowledgeBaseId, candidate.kind(), candidate.id()),
                        snapshot.versionId(),
                        snapshot.versionNo(),
                        "SYSTEM",
                        "AI",
                        null));
        return true;
    }

    /** 疑似目标可能是生效项或候选：候选已生效或已映射时取其终结目标，再沿重定向链解析到同 kind 生效项。 */
    private UUID resolveSuspect(Long knowledgeBaseId, State state, CandidateRow candidate) {
        var targetId = candidate.suspectTargetId();
        if (!state.isItem(candidate.kind(), targetId)) {
            var suspect = store.findCandidateById(knowledgeBaseId, targetId).orElse(null);
            if (suspect == null || !candidate.kind().equals(suspect.kind())) {
                return null;
            }
            targetId =
                    switch (suspect.status()) {
                        case "PROMOTED" -> suspect.promotedItemId();
                        case "MAPPED" -> suspect.mappedTargetId();
                        default -> null;
                    };
            if (targetId == null) {
                return null;
            }
        }
        if (state.createdIds.contains(targetId)) {
            return targetId;
        }
        if (OntologyStore.ENTITY_TYPE.equals(candidate.kind())) {
            var entity = activeEntity(targetId, state.entityById);
            return entity == null ? null : entity.id();
        }
        var relation = activeRelation(targetId, state.relationById);
        return relation == null ? null : relation.id();
    }

    private static String changeSummary(List<Promoted> promoted) {
        var changes = new ArrayList<Map<String, Object>>();
        for (var item : promoted) {
            var change = new LinkedHashMap<String, Object>();
            change.put("change", "PROMOTE");
            change.put("kind", item.candidate().kind());
            change.put("code", item.code());
            change.put("name", item.candidate().displayName());
            change.put("itemId", item.itemId());
            change.put("candidateId", item.candidate().id());
            changes.add(change);
        }
        return JsonUtils.toJsonString(changes);
    }

    private record Promoted(CandidateRow candidate, UUID itemId, String code) {}

    /** 锁内的项表工作状态：按编码与 ID 索引，随本次新建项更新容量计数与编码占用。 */
    private final class State {
        private final Map<UUID, EntityTypeRow> entityById = new HashMap<>();
        private final Map<UUID, RelationTypeRow> relationById = new HashMap<>();
        private final Map<String, ItemRef> entityCodes = new HashMap<>();
        private final Map<String, ItemRef> relationCodes = new HashMap<>();
        private final Set<UUID> createdIds = new HashSet<>();
        private int activeEntities;
        private int activeRelations;

        private State(List<EntityTypeRow> entityRows, List<RelationTypeRow> relationRows) {
            for (var row : entityRows) {
                var active = OntologyStore.ACTIVE.equals(row.status());
                entityById.put(row.id(), row);
                entityCodes.put(row.code(), new ItemRef(row.id(), active));
                if (active) {
                    activeEntities++;
                }
            }
            for (var row : relationRows) {
                var active = OntologyStore.ACTIVE.equals(row.status());
                relationById.put(row.id(), row);
                relationCodes.put(row.code(), new ItemRef(row.id(), active));
                if (active) {
                    activeRelations++;
                }
            }
        }

        private boolean hasCapacity(boolean entity) {
            return entity
                    ? activeEntities < properties.maxActiveEntityTypes()
                    : activeRelations < properties.maxActiveRelationTypes();
        }

        private Map<String, ItemRef> codes(boolean entity) {
            return entity ? entityCodes : relationCodes;
        }

        private boolean isItem(String kind, UUID id) {
            return createdIds.contains(id)
                    || (OntologyStore.ENTITY_TYPE.equals(kind)
                            ? entityById.containsKey(id)
                            : relationById.containsKey(id));
        }
    }
}
