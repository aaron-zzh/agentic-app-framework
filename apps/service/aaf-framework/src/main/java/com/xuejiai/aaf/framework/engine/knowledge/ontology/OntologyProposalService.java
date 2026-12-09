package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyChangeApplier.AddSynonym;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyChangeApplier.Change;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyChangeApplier.MoveEntityType;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyChangeApplier.Plan;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyChangeApplier.RenameEntityType;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyChangeApplier.RenameRelationType;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyChangeApplier.ReplaceConstraints;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyChangeApplier.RepointSynonyms;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyChangeApplier.RetireEntityType;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyChangeApplier.RetireRelationType;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.EntityTypeRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.NewProposal;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.OntologyLock;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.ProposalRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.RelationTypeRow;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import tools.jackson.core.type.TypeReference;

/**
 * 本体结构性变更提案：创建、审核通过与驳回。
 *
 * <ul>
 *   <li>{@link #propose}：锁本体行，按编码定位涉及项，用 {@link OntologyChangeApplier}
 *       试算校验，统计涉及项当前的影响范围并记录基线版本。提案只是一行记录，通过前不修改项表与版本（AC-10、AC-11）。
 *   <li>{@link #approve}：锁本体行与提案行，先做过期判定（AC-14，过期即置为 EXPIRED 并返回）；再按变更类型修改项表与同义词，生成 {@code
 *       PROPOSAL_APPROVED} 版本，提案置为 APPROVED 并登记回填（{@code version:{no}}），提交后投递回填任务。回填成功后由回填服务置为
 *       APPLIED（AC-12）。
 *   <li>{@link #reject}：要求审核意见，只更新提案行（AC-13）。
 * </ul>
 *
 * <p>不调用模型，不写本体向量。参数或变更不合法抛 {@link BusinessException}，事务整体回滚，提案保持原状态。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OntologyProposalService {

    public static final String PENDING = "PENDING";
    public static final String APPROVED = "APPROVED";
    public static final String REJECTED = "REJECTED";
    public static final String EXPIRED = "EXPIRED";

    static final int MAX_REASON_LENGTH = 1000;
    static final int MAX_COMMENT_LENGTH = 1000;

    private static final String PROPOSAL_SOURCE = "PROPOSAL";
    private static final TypeReference<Map<String, Object>> PAYLOAD_TYPE = new TypeReference<>() {};

    private final OntologyStore store;
    private final OntologyBackfillQueue backfillQueue;

    /** 提案创建者或审核者（Polymorphic Actor）：type 为 HUMAN / AI，AI 的 id 可为空。 */
    public record ActorRef(String type, Long id) {
        private static final Set<String> TYPES = Set.of("HUMAN", "AI");

        public ActorRef {
            if (!TYPES.contains(type)) {
                throw new IllegalArgumentException("非法的操作者类型: " + type);
            }
        }

        public static ActorRef human(Long userId) {
            return new ActorRef("HUMAN", Objects.requireNonNull(userId, "userId"));
        }

        public boolean isHuman() {
            return "HUMAN".equals(type);
        }
    }

    /**
     * 提案草稿；涉及项按编码给出。
     *
     * @param targetCode MERGE 的目标项、REPARENT 的新父类型（为空表示改为根类型）；其余变更不填
     * @param payload 变更内容，键见 {@link OntologyChangeApplier.Change}
     */
    public record ProposalDraft(
            String changeType,
            String targetKind,
            String sourceCode,
            String targetCode,
            Map<String, Object> payload,
            String reason) {}

    /** 审核结果：APPROVED 时带新版本与回填 ID（回填已登记时为空）；EXPIRED 时两者为空。 */
    public record ProposalReviewResult(String status, UUID resultVersionId, UUID backfillId) {}

    // ------------------------------------------------------------------ 创建

    @Transactional
    public UUID propose(Long knowledgeBaseId, ProposalDraft draft, ActorRef actor) {
        Objects.requireNonNull(knowledgeBaseId, "knowledgeBaseId");
        Objects.requireNonNull(draft, "draft");
        Objects.requireNonNull(actor, "actor");
        if (!OntologyChangeApplier.CHANGE_TYPES.contains(draft.changeType())) {
            throw badRequest("非法的变更类型: " + draft.changeType());
        }
        var entity = OntologyStore.ENTITY_TYPE.equals(draft.targetKind());
        if (!entity && !OntologyStore.RELATION_TYPE.equals(draft.targetKind())) {
            throw badRequest("非法的对象类型: " + draft.targetKind());
        }
        var reason = strip(draft.reason());
        if (reason.isEmpty() || reason.length() > MAX_REASON_LENGTH) {
            throw badRequest("理由为空或超过 " + MAX_REASON_LENGTH + " 字");
        }

        var lock = store.lock(knowledgeBaseId);
        var entityRows = store.findEntityTypes(knowledgeBaseId);
        var relationRows = store.findRelationTypes(knowledgeBaseId);
        var sourceId = itemId(entity, draft.sourceCode(), entityRows, relationRows, "涉及项");
        var targetCode = strip(draft.targetCode());
        var targetId =
                targetCode.isEmpty()
                        ? null
                        : itemId(entity, targetCode, entityRows, relationRows, "目标项");
        var change =
                new Change(
                        draft.changeType(),
                        draft.targetKind(),
                        sourceId,
                        targetId,
                        draft.payload());
        // 试算：不合法的变更在创建时即拒绝，通过前不修改项表
        plan(entityRows, relationRows, change);
        if (store.existsPendingProposal(
                knowledgeBaseId, change.changeType(), change.targetKind(), sourceId, targetId)) {
            throw badRequest("已有相同的待审核提案");
        }
        var proposalId =
                store.insertProposal(
                        knowledgeBaseId,
                        new NewProposal(
                                change.changeType(),
                                change.targetKind(),
                                sourceId,
                                targetId,
                                JsonUtils.toJsonString(change.payload()),
                                reason,
                                store.itemImpactJson(
                                        knowledgeBaseId, change.targetKind(), sourceId),
                                lock.currentVersionId(),
                                lock.currentVersionNo(),
                                actor.isHuman() ? "ADMIN" : "SYSTEM",
                                actor.type(),
                                actor.id()));
        log.info(
                "[OntologyProposal] 创建提案: knowledgeBaseId={}, proposalId={}, change={}, kind={}, source={}, target={}, baseVersionNo={}",
                knowledgeBaseId,
                proposalId,
                change.changeType(),
                change.targetKind(),
                draft.sourceCode(),
                targetCode.isEmpty() ? null : targetCode,
                lock.currentVersionNo());
        return proposalId;
    }

    // ------------------------------------------------------------------ 审核

    /** 锁本体行 → 过期判定 → 应用变更 → 新版本 → APPROVED → 登记回填。 */
    @Transactional
    public ProposalReviewResult approve(UUID proposalId, ActorRef reviewer) {
        Objects.requireNonNull(reviewer, "reviewer");
        var knowledgeBaseId = requireProposal(proposalId).knowledgeBaseId();
        var lock = store.lock(knowledgeBaseId);
        var proposal = lockPending(knowledgeBaseId, proposalId);
        var entityRows = store.findEntityTypes(knowledgeBaseId);
        var relationRows = store.findRelationTypes(knowledgeBaseId);
        var change = change(proposal);
        if (OntologyChangeApplier.isStale(
                proposal.baseVersionNo(),
                lock.currentVersionNo(),
                entityRows,
                relationRows,
                change)) {
            store.updateProposalStatus(
                    knowledgeBaseId, proposalId, EXPIRED, null, null, reviewer.id());
            log.info(
                    "[OntologyProposal] 提案过期: knowledgeBaseId={}, proposalId={}, baseVersionNo={}, currentVersionNo={}",
                    knowledgeBaseId,
                    proposalId,
                    proposal.baseVersionNo(),
                    lock.currentVersionNo());
            return new ProposalReviewResult(EXPIRED, null, null);
        }

        var plan = plan(entityRows, relationRows, change);
        execute(lock, plan);
        var snapshot =
                store.createVersion(
                        lock, "PROPOSAL_APPROVED", proposalId, changeSummary(proposal, plan));
        store.updateProposalStatus(
                knowledgeBaseId, proposalId, APPROVED, snapshot.versionId(), null, reviewer.id());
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
                "[OntologyProposal] 提案通过: knowledgeBaseId={}, proposalId={}, change={}, source={}, target={}, versionNo={}, operations={}",
                knowledgeBaseId,
                proposalId,
                proposal.changeType(),
                plan.sourceCode(),
                plan.targetCode(),
                snapshot.versionNo(),
                plan.operations().size());
        return new ProposalReviewResult(APPROVED, snapshot.versionId(), backfillId);
    }

    /** 只改提案状态与审核意见，本体与实例不变。 */
    @Transactional
    public void reject(UUID proposalId, String comment, ActorRef reviewer) {
        Objects.requireNonNull(reviewer, "reviewer");
        var reviewComment = strip(comment);
        if (reviewComment.isEmpty()) {
            throw badRequest("驳回需填写审核意见");
        }
        if (reviewComment.length() > MAX_COMMENT_LENGTH) {
            throw badRequest("审核意见超过 " + MAX_COMMENT_LENGTH + " 字");
        }
        var knowledgeBaseId = requireProposal(proposalId).knowledgeBaseId();
        lockPending(knowledgeBaseId, proposalId);
        store.updateProposalStatus(
                knowledgeBaseId, proposalId, REJECTED, null, reviewComment, reviewer.id());
        log.info(
                "[OntologyProposal] 提案驳回: knowledgeBaseId={}, proposalId={}",
                knowledgeBaseId,
                proposalId);
    }

    // ------------------------------------------------------------------ 执行

    private void execute(OntologyLock lock, Plan plan) {
        var knowledgeBaseId = lock.knowledgeBaseId();
        for (var operation : plan.operations()) {
            switch (operation) {
                case RetireEntityType retire ->
                        store.retireEntityType(
                                lock, retire.id(), retire.status(), retire.redirectToId());
                case MoveEntityType move ->
                        store.reparentEntityType(lock, move.id(), move.parentId(), move.depth());
                case RenameEntityType rename ->
                        store.renameEntityType(
                                lock, rename.id(), rename.displayName(), rename.definition());
                case RetireRelationType retire ->
                        store.retireRelationType(
                                lock, retire.id(), retire.status(), retire.redirectToId());
                case RenameRelationType rename ->
                        store.renameRelationType(
                                lock,
                                rename.id(),
                                rename.displayName(),
                                rename.definition(),
                                rename.inverseDisplayName());
                case ReplaceConstraints replace ->
                        store.replaceRelationConstraints(lock, replace.id(), replace.draft());
                case RepointSynonyms repoint ->
                        store.repointSynonyms(
                                knowledgeBaseId,
                                repoint.targetKind(),
                                repoint.fromTargetId(),
                                repoint.toTargetId());
                case AddSynonym synonym ->
                        store.insertSynonym(
                                knowledgeBaseId,
                                synonym.targetKind(),
                                synonym.targetId(),
                                synonym.normalizedText(),
                                synonym.rawText(),
                                synonym.inverse(),
                                PROPOSAL_SOURCE,
                                null);
            }
        }
    }

    // ------------------------------------------------------------------ 工具

    private static Plan plan(
            List<EntityTypeRow> entityRows, List<RelationTypeRow> relationRows, Change change) {
        try {
            return OntologyChangeApplier.apply(entityRows, relationRows, change);
        } catch (IllegalArgumentException ex) {
            throw badRequest("本体变更不合法: " + ex.getMessage());
        }
    }

    private static Change change(ProposalRow proposal) {
        var payload = JsonUtils.parseObject(proposal.payloadJson(), PAYLOAD_TYPE);
        return new Change(
                proposal.changeType(),
                proposal.targetKind(),
                proposal.sourceItemId(),
                proposal.targetItemId(),
                payload);
    }

    /** 按编码定位项（任意状态，是否生效由应用器校验）。 */
    private static UUID itemId(
            boolean entity,
            String code,
            List<EntityTypeRow> entityRows,
            List<RelationTypeRow> relationRows,
            String role) {
        var trimmed = strip(code);
        if (trimmed.isEmpty()) {
            throw badRequest(role + "编码不能为空");
        }
        var id =
                entity
                        ? entityRows.stream()
                                .filter(row -> row.code().equals(trimmed))
                                .map(EntityTypeRow::id)
                                .findFirst()
                        : relationRows.stream()
                                .filter(row -> row.code().equals(trimmed))
                                .map(RelationTypeRow::id)
                                .findFirst();
        return id.orElseThrow(() -> badRequest(role + "不存在: " + trimmed));
    }

    private ProposalRow requireProposal(UUID proposalId) {
        Objects.requireNonNull(proposalId, "proposalId");
        return store.findProposal(proposalId)
                .orElseThrow(() -> new BusinessException(GlobalErrorCode.NOT_FOUND, "本体变更提案不存在"));
    }

    private ProposalRow lockPending(Long knowledgeBaseId, UUID proposalId) {
        var proposal =
                store.lockProposal(knowledgeBaseId, proposalId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.NOT_FOUND, "本体变更提案不存在"));
        if (!PENDING.equals(proposal.status())) {
            throw badRequest("提案不是待审核状态: " + proposal.status());
        }
        return proposal;
    }

    private static String changeSummary(ProposalRow proposal, Plan plan) {
        var change = new LinkedHashMap<String, Object>();
        change.put("change", proposal.changeType());
        change.put("kind", proposal.targetKind());
        change.put("code", plan.sourceCode());
        change.put("targetCode", plan.targetCode());
        change.put("proposalId", proposal.id());
        change.put("origin", proposal.origin());
        return JsonUtils.toJsonString(List.of(change));
    }

    private static String strip(String value) {
        return value == null ? "" : value.strip();
    }

    private static BusinessException badRequest(String message) {
        return new BusinessException(GlobalErrorCode.BAD_REQUEST, message);
    }
}
