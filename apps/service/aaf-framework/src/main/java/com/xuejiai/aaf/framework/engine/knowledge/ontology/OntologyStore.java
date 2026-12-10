package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import lombok.RequiredArgsConstructor;

/**
 * 本体表 JDBC 访问：快照读取、本体行锁、按项表生成新版本、项变更、同义词、候选、支持行、提案、回填与本体向量。
 *
 * <p>写操作一律要求调用方已开启事务（{@link Propagation#MANDATORY}），并先通过 {@link #lock(Long)} 对 {@code
 * ai_knowledge_ontology} 行加 {@code FOR UPDATE}：演进、提案审批、回填与系统片段登记按知识库串行。项变更写入的 {@code
 * changed_version_no} / {@code introduced_version_no} 取 {@link OntologyLock#nextVersionNo()}，随后由
 * {@link #createVersion} 在同一事务内生成该版本。入库 run 只读快照，不持锁。
 */
@Component
@RequiredArgsConstructor
@EnableConfigurationProperties(OntologyProperties.class)
public class OntologyStore {

    public static final String ENTITY_TYPE = "ENTITY_TYPE";
    public static final String RELATION_TYPE = "RELATION_TYPE";
    public static final String ACTIVE = "ACTIVE";
    public static final String MERGED = "MERGED";
    public static final String DELETED = "DELETED";

    private static final Set<String> VERSION_TRIGGERS =
            Set.of("CANDIDATE_PROMOTED", "PROPOSAL_APPROVED", "SYSTEM_REGISTERED");

    private final JdbcTemplate jdbcTemplate;

    /** 本体行锁的结果；版本号在锁内读取，保证同一知识库的新版本号连续。 */
    public record OntologyLock(
            Long knowledgeBaseId,
            UUID currentVersionId,
            int currentVersionNo,
            String settingsJson) {
        public int nextVersionNo() {
            return currentVersionNo + 1;
        }
    }

    public record EntityTypeRow(
            UUID id,
            String code,
            String displayName,
            String definition,
            UUID parentId,
            int depth,
            String source,
            String status,
            UUID redirectToId,
            boolean protectedType,
            int introducedVersionNo,
            int changedVersionNo) {}

    /** 关系类型行；subjectTypeIds / objectTypeIds 为空表示该角色不限。 */
    public record RelationTypeRow(
            UUID id,
            String code,
            String displayName,
            String definition,
            boolean allowsEntityObject,
            boolean allowsLiteralObject,
            boolean symmetric,
            String inverseDisplayName,
            String source,
            String status,
            UUID redirectToId,
            int introducedVersionNo,
            int changedVersionNo,
            Set<UUID> subjectTypeIds,
            Set<UUID> objectTypeIds) {}

    public record RelationTypeDraft(
            String code,
            String displayName,
            String definition,
            boolean allowsEntityObject,
            boolean allowsLiteralObject,
            boolean symmetric,
            String inverseDisplayName,
            Set<UUID> subjectTypeIds,
            Set<UUID> objectTypeIds) {
        public RelationTypeDraft {
            subjectTypeIds = subjectTypeIds == null ? Set.of() : Set.copyOf(subjectTypeIds);
            objectTypeIds = objectTypeIds == null ? Set.of() : Set.copyOf(objectTypeIds);
        }
    }

    public record SynonymRow(
            UUID id,
            String targetKind,
            UUID targetId,
            String normalizedText,
            String rawText,
            boolean inverse,
            String source) {}

    public record CandidateRow(
            UUID id,
            String kind,
            String normalizedName,
            String displayName,
            String codeSuggestion,
            String definition,
            UUID parentTypeId,
            String status,
            UUID mappedTargetId,
            UUID promotedItemId,
            UUID suspectTargetId,
            String blockedReason,
            UUID firstRunId) {}

    public record NewCandidate(
            String kind,
            String normalizedName,
            String displayName,
            String codeSuggestion,
            String definition,
            UUID parentTypeId,
            UUID suspectTargetId,
            UUID firstRunId) {}

    public record NewProposal(
            String changeType,
            String targetKind,
            UUID sourceItemId,
            UUID targetItemId,
            String payloadJson,
            String reason,
            String impactJson,
            UUID baseVersionId,
            int baseVersionNo,
            String origin,
            String createdByType,
            Long createdBy) {}

    public record ProposalRow(
            UUID id,
            Long knowledgeBaseId,
            String changeType,
            String targetKind,
            UUID sourceItemId,
            UUID targetItemId,
            String payloadJson,
            String reason,
            String impactJson,
            UUID baseVersionId,
            int baseVersionNo,
            String origin,
            String status,
            UUID resultVersionId,
            String reviewComment) {}

    // ------------------------------------------------------------------ 锁与快照

    /** 锁定本体行；不存在即数据异常（触发器为每个知识库初始化版本 1）。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public OntologyLock lock(Long knowledgeBaseId) {
        var locked =
                jdbcTemplate.query(
                        """
                        SELECT current_version_id, current_version_no, settings::text
                        FROM ai_knowledge_ontology
                        WHERE knowledge_base_id = ?
                        FOR UPDATE
                        """,
                        (rs, rowNum) ->
                                new OntologyLock(
                                        knowledgeBaseId,
                                        rs.getObject(1, UUID.class),
                                        rs.getInt(2),
                                        rs.getString(3)),
                        knowledgeBaseId);
        if (locked.isEmpty()) {
            throw new IllegalStateException("知识库缺少本体: " + knowledgeBaseId);
        }
        return locked.getFirst();
    }

    /** 读取知识库当前生效版本的快照（MVCC 读，不加锁）。 */
    @Transactional(readOnly = true)
    public OntologySnapshot currentSnapshot(Long knowledgeBaseId) {
        var snapshots =
                jdbcTemplate.query(
                        """
                        SELECT v.knowledge_base_id, v.stable_id, v.snapshot_digest, v.snapshot::text
                        FROM ai_knowledge_ontology o
                        JOIN ai_knowledge_ontology_version v
                          ON v.stable_id = o.current_version_id AND v.knowledge_base_id = o.knowledge_base_id
                        WHERE o.knowledge_base_id = ?
                        """,
                        (rs, rowNum) -> parseSnapshot(rs),
                        knowledgeBaseId);
        if (snapshots.isEmpty()) {
            throw new IllegalStateException("知识库缺少本体: " + knowledgeBaseId);
        }
        return snapshots.getFirst();
    }

    /** 按版本 ID 读取快照（run 复用时按 ingest_run.ontology_version_id 加载）。 */
    @Transactional(readOnly = true)
    public OntologySnapshot snapshot(UUID versionId) {
        var snapshots =
                jdbcTemplate.query(
                        """
                        SELECT knowledge_base_id, stable_id, snapshot_digest, snapshot::text
                        FROM ai_knowledge_ontology_version
                        WHERE stable_id = ?
                        """,
                        (rs, rowNum) -> parseSnapshot(rs),
                        versionId);
        if (snapshots.isEmpty()) {
            throw new IllegalStateException("本体版本不存在: " + versionId);
        }
        return snapshots.getFirst();
    }

    /**
     * 按项表当前状态生成新版本：构建快照、旧版本置为 SUPERSEDED、新版本置为 ACTIVE、更新本体行指针。演进、提案审批与片段登记共用。
     *
     * @param changeSummaryJson JSON 数组，记录本次变更
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public OntologySnapshot createVersion(
            OntologyLock lock, String triggerType, UUID triggerRefId, String changeSummaryJson) {
        if (!VERSION_TRIGGERS.contains(triggerType)) {
            throw new IllegalArgumentException("非法的本体版本触发类型: " + triggerType);
        }
        var knowledgeBaseId = lock.knowledgeBaseId();
        var versionNo = lock.nextVersionNo();
        var snapshot =
                buildSnapshot(
                        knowledgeBaseId,
                        UUID.randomUUID(),
                        versionNo,
                        findEntityTypes(knowledgeBaseId),
                        findRelationTypes(knowledgeBaseId));
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_ontology_version
                SET status = 'SUPERSEDED', superseded_at = CURRENT_TIMESTAMP
                WHERE knowledge_base_id = ? AND status = 'ACTIVE'
                """,
                knowledgeBaseId);
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_ontology_version
                    (stable_id, knowledge_base_id, version_no, status, trigger_type, trigger_ref_id,
                     snapshot, snapshot_digest, change_summary, org_id, workspace_id)
                VALUES (?, ?, ?, 'ACTIVE', ?, ?, CAST(? AS jsonb), ?, CAST(? AS jsonb),
                        (SELECT org_id FROM ai_knowledge_base WHERE id = ?),
                        (SELECT workspace_id FROM ai_knowledge_base WHERE id = ?))
                """,
                snapshot.versionId(),
                knowledgeBaseId,
                versionNo,
                triggerType,
                triggerRefId,
                snapshot.canonicalJson(),
                snapshot.digest(),
                changeSummaryJson,
                knowledgeBaseId,
                knowledgeBaseId);
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_ontology
                SET current_version_id = ?, current_version_no = ?, updated_at = CURRENT_TIMESTAMP
                WHERE knowledge_base_id = ?
                """,
                snapshot.versionId(),
                versionNo,
                knowledgeBaseId);
        return snapshot;
    }

    // ------------------------------------------------------------------ 实体类型

    @Transactional(readOnly = true)
    public List<EntityTypeRow> findEntityTypes(Long knowledgeBaseId) {
        return jdbcTemplate.query(
                """
                SELECT stable_id, code, display_name, definition, parent_id, depth, source, status,
                       redirect_to_id, protected, introduced_version_no, changed_version_no
                FROM ai_knowledge_entity_type
                WHERE knowledge_base_id = ?
                ORDER BY code
                """,
                (rs, rowNum) ->
                        new EntityTypeRow(
                                rs.getObject(1, UUID.class),
                                rs.getString(2),
                                rs.getString(3),
                                rs.getString(4),
                                rs.getObject(5, UUID.class),
                                rs.getInt(6),
                                rs.getString(7),
                                rs.getString(8),
                                rs.getObject(9, UUID.class),
                                rs.getBoolean(10),
                                rs.getInt(11),
                                rs.getInt(12)),
                knowledgeBaseId);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public UUID insertEntityType(
            OntologyLock lock,
            String code,
            String displayName,
            String definition,
            UUID parentId,
            int depth,
            String source) {
        return jdbcTemplate.queryForObject(
                """
                INSERT INTO ai_knowledge_entity_type
                    (knowledge_base_id, code, display_name, definition, parent_id, depth, source,
                     status, introduced_version_no, changed_version_no, org_id, workspace_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?,
                        (SELECT org_id FROM ai_knowledge_base WHERE id = ?),
                        (SELECT workspace_id FROM ai_knowledge_base WHERE id = ?))
                RETURNING stable_id
                """,
                UUID.class,
                lock.knowledgeBaseId(),
                code,
                displayName,
                definition,
                parentId,
                depth,
                source,
                lock.nextVersionNo(),
                lock.nextVersionNo(),
                lock.knowledgeBaseId(),
                lock.knowledgeBaseId());
    }

    /** 合并或删除：status 置为 MERGED / DELETED 并写重定向目标。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void retireEntityType(OntologyLock lock, UUID id, String status, UUID redirectToId) {
        requireRetiredStatus(status);
        requireUpdated(
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_entity_type
                        SET status = ?, redirect_to_id = ?, changed_version_no = ?
                        WHERE stable_id = ? AND knowledge_base_id = ? AND status = 'ACTIVE'
                          AND protected = FALSE
                        """,
                        status,
                        redirectToId,
                        lock.nextVersionNo(),
                        id,
                        lock.knowledgeBaseId()),
                id);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void reparentEntityType(OntologyLock lock, UUID id, UUID parentId, int depth) {
        requireUpdated(
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_entity_type
                        SET parent_id = ?, depth = ?, changed_version_no = ?
                        WHERE stable_id = ? AND knowledge_base_id = ? AND status = 'ACTIVE'
                        """,
                        parentId,
                        depth,
                        lock.nextVersionNo(),
                        id,
                        lock.knowledgeBaseId()),
                id);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void renameEntityType(
            OntologyLock lock, UUID id, String displayName, String definition) {
        requireUpdated(
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_entity_type
                        SET display_name = ?, definition = ?, changed_version_no = ?
                        WHERE stable_id = ? AND knowledge_base_id = ? AND status = 'ACTIVE'
                        """,
                        displayName,
                        definition,
                        lock.nextVersionNo(),
                        id,
                        lock.knowledgeBaseId()),
                id);
    }

    // ------------------------------------------------------------------ 关系类型

    @Transactional(readOnly = true)
    public List<RelationTypeRow> findRelationTypes(Long knowledgeBaseId) {
        var subjects = new HashMap<UUID, Set<UUID>>();
        var objects = new HashMap<UUID, Set<UUID>>();
        jdbcTemplate.query(
                """
                SELECT relation_type_id, role, entity_type_id
                FROM ai_knowledge_relation_type_constraint
                WHERE knowledge_base_id = ?
                """,
                rs -> {
                    var target = "SUBJECT".equals(rs.getString(2)) ? subjects : objects;
                    target.computeIfAbsent(rs.getObject(1, UUID.class), key -> new HashSet<>())
                            .add(rs.getObject(3, UUID.class));
                },
                knowledgeBaseId);
        return jdbcTemplate.query(
                """
                SELECT stable_id, code, display_name, definition, allows_entity_object,
                       allows_literal_object, is_symmetric, inverse_display_name, source, status,
                       redirect_to_id, introduced_version_no, changed_version_no
                FROM ai_knowledge_relation_type
                WHERE knowledge_base_id = ?
                ORDER BY code
                """,
                (rs, rowNum) -> {
                    var id = rs.getObject(1, UUID.class);
                    return new RelationTypeRow(
                            id,
                            rs.getString(2),
                            rs.getString(3),
                            rs.getString(4),
                            rs.getBoolean(5),
                            rs.getBoolean(6),
                            rs.getBoolean(7),
                            rs.getString(8),
                            rs.getString(9),
                            rs.getString(10),
                            rs.getObject(11, UUID.class),
                            rs.getInt(12),
                            rs.getInt(13),
                            Set.copyOf(subjects.getOrDefault(id, Set.of())),
                            Set.copyOf(objects.getOrDefault(id, Set.of())));
                },
                knowledgeBaseId);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public UUID insertRelationType(OntologyLock lock, RelationTypeDraft draft, String source) {
        var id =
                jdbcTemplate.queryForObject(
                        """
                        INSERT INTO ai_knowledge_relation_type
                            (knowledge_base_id, code, display_name, definition, allows_entity_object,
                             allows_literal_object, is_symmetric, inverse_display_name, source, status,
                             introduced_version_no, changed_version_no, org_id, workspace_id)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?,
                                (SELECT org_id FROM ai_knowledge_base WHERE id = ?),
                                (SELECT workspace_id FROM ai_knowledge_base WHERE id = ?))
                        RETURNING stable_id
                        """,
                        UUID.class,
                        lock.knowledgeBaseId(),
                        draft.code(),
                        draft.displayName(),
                        draft.definition(),
                        draft.allowsEntityObject(),
                        draft.allowsLiteralObject(),
                        draft.symmetric(),
                        draft.inverseDisplayName(),
                        source,
                        lock.nextVersionNo(),
                        lock.nextVersionNo(),
                        lock.knowledgeBaseId(),
                        lock.knowledgeBaseId());
        insertConstraints(lock.knowledgeBaseId(), id, draft);
        return id;
    }

    /** 合并（MERGED，需目标）或删除（DELETED，目标为空，事实由回填转为未归类）。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void retireRelationType(OntologyLock lock, UUID id, String status, UUID redirectToId) {
        requireRetiredStatus(status);
        requireUpdated(
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_relation_type
                        SET status = ?, redirect_to_id = ?, changed_version_no = ?
                        WHERE stable_id = ? AND knowledge_base_id = ? AND status = 'ACTIVE'
                        """,
                        status,
                        redirectToId,
                        lock.nextVersionNo(),
                        id,
                        lock.knowledgeBaseId()),
                id);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void renameRelationType(
            OntologyLock lock,
            UUID id,
            String displayName,
            String definition,
            String inverseDisplayName) {
        requireUpdated(
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_relation_type
                        SET display_name = ?, definition = ?, inverse_display_name = ?,
                            changed_version_no = ?
                        WHERE stable_id = ? AND knowledge_base_id = ? AND status = 'ACTIVE'
                        """,
                        displayName,
                        definition,
                        inverseDisplayName,
                        lock.nextVersionNo(),
                        id,
                        lock.knowledgeBaseId()),
                id);
    }

    /** 替换约束行与客体、对称、反向名称设置；draft 的 code 与名称不参与更新。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void replaceRelationConstraints(OntologyLock lock, UUID id, RelationTypeDraft draft) {
        requireUpdated(
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_relation_type
                        SET allows_entity_object = ?, allows_literal_object = ?, is_symmetric = ?,
                            inverse_display_name = ?, changed_version_no = ?
                        WHERE stable_id = ? AND knowledge_base_id = ? AND status = 'ACTIVE'
                        """,
                        draft.allowsEntityObject(),
                        draft.allowsLiteralObject(),
                        draft.symmetric(),
                        draft.inverseDisplayName(),
                        lock.nextVersionNo(),
                        id,
                        lock.knowledgeBaseId()),
                id);
        jdbcTemplate.update(
                "DELETE FROM ai_knowledge_relation_type_constraint WHERE relation_type_id = ? AND knowledge_base_id = ?",
                id,
                lock.knowledgeBaseId());
        insertConstraints(lock.knowledgeBaseId(), id, draft);
    }

    // ------------------------------------------------------------------ 同义词

    @Transactional(readOnly = true)
    public List<SynonymRow> findSynonyms(Long knowledgeBaseId, String targetKind) {
        return jdbcTemplate.query(
                """
                SELECT id, target_kind, target_id, normalized_text, raw_text, inverse, source
                FROM ai_knowledge_ontology_synonym
                WHERE knowledge_base_id = ? AND target_kind = ?
                """,
                (rs, rowNum) ->
                        new SynonymRow(
                                rs.getObject(1, UUID.class),
                                rs.getString(2),
                                rs.getObject(3, UUID.class),
                                rs.getString(4),
                                rs.getString(5),
                                rs.getBoolean(6),
                                rs.getString(7)),
                knowledgeBaseId,
                targetKind);
    }

    /** 登记同义词；同一知识库同类规范化写法已存在时不覆盖，返回 false。同义词不产生新版本。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean insertSynonym(
            Long knowledgeBaseId,
            String targetKind,
            UUID targetId,
            String normalizedText,
            String rawText,
            boolean inverse,
            String source,
            UUID sourceRunId) {
        return jdbcTemplate.update(
                        """
                        INSERT INTO ai_knowledge_ontology_synonym
                            (knowledge_base_id, target_kind, target_id, normalized_text, raw_text,
                             inverse, source, source_run_id)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (knowledge_base_id, target_kind, normalized_text) DO NOTHING
                        """,
                        knowledgeBaseId,
                        targetKind,
                        targetId,
                        normalizedText,
                        rawText,
                        inverse,
                        source,
                        sourceRunId)
                > 0;
    }

    /** 合并时把源项的同义词改指向目标项；规范化写法不变，不会触发唯一键冲突。返回改写行数。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public int repointSynonyms(
            Long knowledgeBaseId, String targetKind, UUID fromTargetId, UUID toTargetId) {
        return jdbcTemplate.update(
                """
                UPDATE ai_knowledge_ontology_synonym
                SET target_id = ?
                WHERE knowledge_base_id = ? AND target_kind = ? AND target_id = ?
                """,
                toTargetId,
                knowledgeBaseId,
                targetKind,
                fromTargetId);
    }

    // ------------------------------------------------------------------ 候选与支持行

    @Transactional(readOnly = true)
    public Optional<CandidateRow> findCandidate(
            Long knowledgeBaseId, String kind, String normalizedName) {
        return jdbcTemplate
                .query(
                        CANDIDATE_SELECT
                                + " WHERE knowledge_base_id = ? AND kind = ? AND normalized_name = ?",
                        (rs, rowNum) -> candidate(rs),
                        knowledgeBaseId,
                        kind,
                        normalizedName)
                .stream()
                .findFirst();
    }

    @Transactional(readOnly = true)
    public Optional<CandidateRow> findCandidateById(Long knowledgeBaseId, UUID candidateId) {
        return jdbcTemplate
                .query(
                        CANDIDATE_SELECT + " WHERE knowledge_base_id = ? AND stable_id = ?",
                        (rs, rowNum) -> candidate(rs),
                        knowledgeBaseId,
                        candidateId)
                .stream()
                .findFirst();
    }

    @Transactional(readOnly = true)
    public List<CandidateRow> findCandidates(Long knowledgeBaseId, String kind, String status) {
        return jdbcTemplate.query(
                CANDIDATE_SELECT + " WHERE knowledge_base_id = ? AND kind = ? AND status = ?",
                (rs, rowNum) -> candidate(rs),
                knowledgeBaseId,
                kind,
                status);
    }

    /** 新建 OBSERVING 候选；同写法已存在时返回已有行（不改变其状态）。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public CandidateRow insertCandidate(Long knowledgeBaseId, NewCandidate candidate) {
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_ontology_candidate
                    (knowledge_base_id, kind, normalized_name, display_name, code_suggestion,
                     definition, parent_type_id, status, suspect_target_id, first_run_id,
                     org_id, workspace_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'OBSERVING', ?, ?,
                        (SELECT org_id FROM ai_knowledge_base WHERE id = ?),
                        (SELECT workspace_id FROM ai_knowledge_base WHERE id = ?))
                ON CONFLICT (knowledge_base_id, kind, normalized_name) DO NOTHING
                """,
                knowledgeBaseId,
                candidate.kind(),
                candidate.normalizedName(),
                candidate.displayName(),
                candidate.codeSuggestion(),
                candidate.definition(),
                candidate.parentTypeId(),
                candidate.suspectTargetId(),
                candidate.firstRunId(),
                knowledgeBaseId,
                knowledgeBaseId);
        return findCandidate(knowledgeBaseId, candidate.kind(), candidate.normalizedName())
                .orElseThrow(() -> new IllegalStateException("候选写入后不可见"));
    }

    /** 更新候选状态与终结目标；blockedReason 只对 OBSERVING 有意义，其余状态写 null。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void updateCandidateStatus(
            Long knowledgeBaseId,
            UUID candidateId,
            String status,
            UUID mappedTargetId,
            UUID promotedItemId,
            String blockedReason) {
        requireUpdated(
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_ontology_candidate
                        SET status = ?, mapped_target_id = ?, promoted_item_id = ?,
                            blocked_reason = ?, updated_at = CURRENT_TIMESTAMP
                        WHERE stable_id = ? AND knowledge_base_id = ?
                        """,
                        status,
                        mappedTargetId,
                        promotedItemId,
                        "OBSERVING".equals(status) ? blockedReason : null,
                        candidateId,
                        knowledgeBaseId),
                candidateId);
    }

    /** 管理员驳回观察中的候选：置为 REJECTED（之后同写法出现不计数），记录审核人；需持本体行锁，与演进串行。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void rejectCandidate(OntologyLock lock, UUID candidateId, Long reviewedBy) {
        requireUpdated(
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_ontology_candidate
                        SET status = 'REJECTED', blocked_reason = NULL, reviewed_by = ?,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE stable_id = ? AND knowledge_base_id = ? AND status = 'OBSERVING'
                        """,
                        reviewedBy,
                        candidateId,
                        lock.knowledgeBaseId()),
                candidateId);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void insertCandidateSupport(
            UUID candidateId, UUID evidenceId, Long knowledgeBaseId, UUID runId, Long documentId) {
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_ontology_candidate_support
                    (candidate_id, evidence_id, knowledge_base_id, run_id, document_id)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (candidate_id, evidence_id) DO NOTHING
                """,
                candidateId,
                evidenceId,
                knowledgeBaseId,
                runId,
                documentId);
    }

    // ------------------------------------------------------------------ 演进计数

    /**
     * OBSERVING 候选及其实时计数。
     *
     * @param occurrences 文档当前 PUBLISHED run（{@code d.active_run_id}）下的不同证据数
     * @param documents 上述支持行的不同文档数
     * @param pendingSupport 是否仍有未终结 run（QUEUED / PROCESSING / READY）的支持行
     * @param firstRunFinished 首个 run 是否已终结；run 行不存在视为已终结
     */
    public record CandidateCounts(
            CandidateRow candidate,
            int occurrences,
            int documents,
            boolean pendingSupport,
            boolean firstRunFinished) {}

    /** 按 SQL 实时聚合 OBSERVING 候选的计数；按出现次数、文档数降序，容量不足时先生效的是支持最多的候选。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public List<CandidateCounts> findObservingCandidateCounts(Long knowledgeBaseId) {
        return jdbcTemplate.query(
                """
                SELECT c.stable_id, c.kind, c.normalized_name, c.display_name, c.code_suggestion,
                       c.definition, c.parent_type_id, c.status, c.mapped_target_id,
                       c.promoted_item_id, c.suspect_target_id, c.blocked_reason, c.first_run_id,
                       COALESCE(p.occurrences, 0), COALESCE(p.documents, 0),
                       EXISTS (
                           SELECT 1 FROM ai_knowledge_ontology_candidate_support s
                           JOIN ai_knowledge_ingest_run r ON r.id = s.run_id
                           WHERE s.candidate_id = c.stable_id
                             AND r.status IN ('QUEUED', 'PROCESSING', 'READY')),
                       NOT EXISTS (
                           SELECT 1 FROM ai_knowledge_ingest_run fr
                           WHERE fr.id = c.first_run_id
                             AND fr.status IN ('QUEUED', 'PROCESSING', 'READY'))
                FROM ai_knowledge_ontology_candidate c
                LEFT JOIN (
                    SELECT s.candidate_id,
                           COUNT(DISTINCT s.evidence_id) AS occurrences,
                           COUNT(DISTINCT s.document_id) AS documents
                    FROM ai_knowledge_ontology_candidate_support s
                    JOIN ai_knowledge_document d
                      ON d.id = s.document_id AND d.active_run_id = s.run_id
                     AND d.deleted = false
                    WHERE s.knowledge_base_id = ?
                    GROUP BY s.candidate_id
                ) p ON p.candidate_id = c.stable_id
                WHERE c.knowledge_base_id = ? AND c.status = 'OBSERVING'
                ORDER BY COALESCE(p.occurrences, 0) DESC, COALESCE(p.documents, 0) DESC,
                         c.created_at, c.stable_id
                """,
                (rs, rowNum) ->
                        new CandidateCounts(
                                candidate(rs),
                                rs.getInt(14),
                                rs.getInt(15),
                                rs.getBoolean(16),
                                rs.getBoolean(17)),
                knowledgeBaseId,
                knowledgeBaseId);
    }

    /** 已发布文档数（存在当前 PUBLISHED run 且未删除），用于小库文档数阈值。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public int countPublishedDocuments(Long knowledgeBaseId) {
        var count =
                jdbcTemplate.queryForObject(
                        """
                        SELECT COUNT(*) FROM ai_knowledge_document
                        WHERE knowledge_base_id = ? AND deleted = false AND active_run_id IS NOT NULL
                        """,
                        Integer.class,
                        knowledgeBaseId);
        return count == null ? 0 : count;
    }

    /**
     * 候选生效后由回填归入新项的实例规模，JSON {@code {entities, facts, documents}}：实体类型统计挂在该候选上的未合并实体及引用它们的事实，
     * 关系类型统计挂在该候选上的事实；文档数取候选支持行。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public String candidateImpactJson(Long knowledgeBaseId, String kind, UUID candidateId) {
        var sql =
                ENTITY_TYPE.equals(kind)
                        ? """
                          WITH typed AS (
                              SELECT id FROM ai_knowledge_entity
                              WHERE knowledge_base_id = ? AND type_candidate_id = ?
                                AND merged_into_id IS NULL)
                          SELECT (SELECT COUNT(*) FROM typed),
                                 (SELECT COUNT(*) FROM ai_knowledge_fact f
                                  WHERE f.knowledge_base_id = ?
                                    AND (f.subject_entity_id IN (SELECT id FROM typed)
                                         OR f.object_entity_id IN (SELECT id FROM typed))),
                                 (SELECT COUNT(DISTINCT s.document_id)
                                  FROM ai_knowledge_ontology_candidate_support s
                                  WHERE s.candidate_id = ?)
                          """
                        : """
                          SELECT 0,
                                 (SELECT COUNT(*) FROM ai_knowledge_fact f
                                  WHERE f.knowledge_base_id = ? AND f.relation_candidate_id = ?),
                                 (SELECT COUNT(DISTINCT s.document_id)
                                  FROM ai_knowledge_ontology_candidate_support s
                                  WHERE s.candidate_id = ?)
                          """;
        Object[] args =
                ENTITY_TYPE.equals(kind)
                        ? new Object[] {knowledgeBaseId, candidateId, knowledgeBaseId, candidateId}
                        : new Object[] {knowledgeBaseId, candidateId, candidateId};
        return jdbcTemplate.queryForObject(
                sql,
                (rs, rowNum) ->
                        "{\"entities\":%d,\"facts\":%d,\"documents\":%d}"
                                .formatted(rs.getLong(1), rs.getLong(2), rs.getLong(3)),
                args);
    }

    /**
     * 提案涉及项当前的实例规模，JSON {@code {entities, facts,
     * documents}}：实体类型统计该类型下未合并的实体及引用它们的事实，关系类型统计归入该关系的事实； 文档数取上述事实在文档当前 PUBLISHED run 下的证据所属文档。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public String itemImpactJson(Long knowledgeBaseId, String kind, UUID itemId) {
        var facts =
                ENTITY_TYPE.equals(kind)
                        ? """
                          WITH typed AS (
                              SELECT id FROM ai_knowledge_entity
                              WHERE knowledge_base_id = ? AND entity_type_id = ?
                                AND merged_into_id IS NULL),
                          facts AS (
                              SELECT f.id FROM ai_knowledge_fact f
                              WHERE f.knowledge_base_id = ?
                                AND (f.subject_entity_id IN (SELECT id FROM typed)
                                     OR f.object_entity_id IN (SELECT id FROM typed)))
                          SELECT (SELECT COUNT(*) FROM typed),
                          """
                        : """
                          WITH facts AS (
                              SELECT f.id FROM ai_knowledge_fact f
                              WHERE f.knowledge_base_id = ? AND f.relation_type_id = ?)
                          SELECT 0,
                          """;
        var sql =
                facts
                        + """
                          (SELECT COUNT(*) FROM facts),
                          (SELECT COUNT(DISTINCT ev.document_id)
                           FROM ai_knowledge_fact_evidence fe
                           JOIN ai_knowledge_evidence ev ON ev.id = fe.evidence_id
                           JOIN ai_knowledge_document d
                             ON d.id = ev.document_id AND d.active_run_id = ev.run_id
                            AND d.deleted = false
                           WHERE fe.knowledge_base_id = ? AND fe.fact_id IN (SELECT id FROM facts))
                          """;
        Object[] args =
                ENTITY_TYPE.equals(kind)
                        ? new Object[] {knowledgeBaseId, itemId, knowledgeBaseId, knowledgeBaseId}
                        : new Object[] {knowledgeBaseId, itemId, knowledgeBaseId};
        return jdbcTemplate.queryForObject(
                sql,
                (rs, rowNum) ->
                        "{\"entities\":%d,\"facts\":%d,\"documents\":%d}"
                                .formatted(rs.getLong(1), rs.getLong(2), rs.getLong(3)),
                args);
    }

    // ------------------------------------------------------------------ 提案与回填

    @Transactional(propagation = Propagation.MANDATORY)
    public UUID insertProposal(Long knowledgeBaseId, NewProposal proposal) {
        return jdbcTemplate.queryForObject(
                """
                INSERT INTO ai_knowledge_ontology_proposal
                    (knowledge_base_id, change_type, target_kind, source_item_id, target_item_id,
                     payload, reason, impact, base_version_id, base_version_no, origin, status,
                     created_by_type, created_by, org_id, workspace_id)
                VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), ?, CAST(? AS jsonb), ?, ?, ?, 'PENDING', ?, ?,
                        (SELECT org_id FROM ai_knowledge_base WHERE id = ?),
                        (SELECT workspace_id FROM ai_knowledge_base WHERE id = ?))
                RETURNING stable_id
                """,
                UUID.class,
                knowledgeBaseId,
                proposal.changeType(),
                proposal.targetKind(),
                proposal.sourceItemId(),
                proposal.targetItemId(),
                proposal.payloadJson(),
                proposal.reason(),
                proposal.impactJson(),
                proposal.baseVersionId(),
                proposal.baseVersionNo(),
                proposal.origin(),
                proposal.createdByType(),
                proposal.createdBy(),
                knowledgeBaseId,
                knowledgeBaseId);
    }

    @Transactional(readOnly = true)
    public Optional<ProposalRow> findProposal(UUID proposalId) {
        return jdbcTemplate
                .query(
                        PROPOSAL_SELECT + " WHERE stable_id = ?",
                        (rs, rowNum) -> proposal(rs),
                        proposalId)
                .stream()
                .findFirst();
    }

    /** 锁定提案行；审批先锁本体行再锁提案行，驳回只锁提案行，不会互相死锁。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<ProposalRow> lockProposal(Long knowledgeBaseId, UUID proposalId) {
        return jdbcTemplate
                .query(
                        PROPOSAL_SELECT
                                + " WHERE stable_id = ? AND knowledge_base_id = ? FOR UPDATE",
                        (rs, rowNum) -> proposal(rs),
                        proposalId,
                        knowledgeBaseId)
                .stream()
                .findFirst();
    }

    /** 同一变更是否已有待审核提案（与部分唯一索引 uk_ai_knowledge_ontology_proposal_pending_v20 同口径）。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean existsPendingProposal(
            Long knowledgeBaseId,
            String changeType,
            String targetKind,
            UUID sourceItemId,
            UUID targetItemId) {
        return Boolean.TRUE.equals(
                jdbcTemplate.queryForObject(
                        """
                        SELECT EXISTS (
                            SELECT 1 FROM ai_knowledge_ontology_proposal
                            WHERE knowledge_base_id = ? AND change_type = ? AND target_kind = ?
                              AND source_item_id = ? AND target_item_id IS NOT DISTINCT FROM CAST(? AS uuid)
                              AND status = 'PENDING')
                        """,
                        Boolean.class,
                        knowledgeBaseId,
                        changeType,
                        targetKind,
                        sourceItemId,
                        targetItemId));
    }

    /** 更新提案状态；reviewedBy 为空时（如 APPLIED、EXPIRED）保留原审核信息。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void updateProposalStatus(
            Long knowledgeBaseId,
            UUID proposalId,
            String status,
            UUID resultVersionId,
            String reviewComment,
            Long reviewedBy) {
        requireUpdated(
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_ontology_proposal
                        SET status = ?,
                            result_version_id = COALESCE(?, result_version_id),
                            review_comment = COALESCE(?, review_comment),
                            reviewed_by = COALESCE(?, reviewed_by),
                            reviewed_at = CASE WHEN CAST(? AS BIGINT) IS NULL THEN reviewed_at ELSE CURRENT_TIMESTAMP END
                        WHERE stable_id = ? AND knowledge_base_id = ?
                        """,
                        status,
                        resultVersionId,
                        reviewComment,
                        reviewedBy,
                        reviewedBy,
                        proposalId,
                        knowledgeBaseId),
                proposalId);
    }

    /** 登记回填；同一知识库、目标版本与触发键已登记时返回 empty（唯一键防重复）。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<UUID> registerBackfill(
            Long knowledgeBaseId, UUID targetVersionId, String triggerKey) {
        return jdbcTemplate
                .queryForList(
                        """
                        INSERT INTO ai_knowledge_ontology_backfill
                            (knowledge_base_id, target_version_id, trigger_key, status,
                             org_id, workspace_id)
                        VALUES (?, ?, ?, 'PENDING',
                                (SELECT org_id FROM ai_knowledge_base WHERE id = ?),
                                (SELECT workspace_id FROM ai_knowledge_base WHERE id = ?))
                        ON CONFLICT (knowledge_base_id, target_version_id, trigger_key) DO NOTHING
                        RETURNING stable_id
                        """,
                        UUID.class,
                        knowledgeBaseId,
                        targetVersionId,
                        triggerKey,
                        knowledgeBaseId,
                        knowledgeBaseId)
                .stream()
                .findFirst();
    }

    /** RUNNING 时累加 attempt 并记录开始时间；SUCCEEDED / FAILED 记录结束时间。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void updateBackfillStatus(
            UUID backfillId, String status, String affectedJson, String errorMessage) {
        requireUpdated(
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_ontology_backfill
                        SET status = ?,
                            attempt = attempt + CASE WHEN ? = 'RUNNING' THEN 1 ELSE 0 END,
                            affected = COALESCE(CAST(? AS jsonb), affected),
                            error_message = ?,
                            started_at = CASE WHEN ? = 'RUNNING' THEN CURRENT_TIMESTAMP ELSE started_at END,
                            finished_at = CASE WHEN ? IN ('SUCCEEDED', 'FAILED') THEN CURRENT_TIMESTAMP ELSE NULL END
                        WHERE stable_id = ?
                        """,
                        status,
                        status,
                        affectedJson,
                        truncate(errorMessage),
                        status,
                        status,
                        backfillId),
                backfillId);
    }

    /** 回填行；targetVersionNo 取自目标版本。 */
    public record BackfillRow(
            UUID id,
            Long knowledgeBaseId,
            UUID targetVersionId,
            int targetVersionNo,
            String triggerKey,
            String status,
            int attempt) {}

    @Transactional(readOnly = true)
    public Optional<BackfillRow> findBackfill(UUID backfillId) {
        return jdbcTemplate
                .query(BACKFILL_SELECT, (rs, rowNum) -> backfill(rs), backfillId)
                .stream()
                .findFirst();
    }

    /** 锁定回填行，防止重复投递的任务并发改写状态（回填事务先锁本体行再锁回填行）。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<BackfillRow> lockBackfill(UUID backfillId) {
        return jdbcTemplate
                .query(
                        BACKFILL_SELECT + " FOR UPDATE OF b",
                        (rs, rowNum) -> backfill(rs),
                        backfillId)
                .stream()
                .findFirst();
    }

    /**
     * 回填成功后把知识库内全部 APPROVED 提案置为 APPLIED（AC-12）。回填收敛到当前项表状态，锁内所有已通过提案的结果版本都不晚于当前版本，因此一并生效。
     *
     * @return 置为 APPLIED 的提案数
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public int applyApprovedProposals(Long knowledgeBaseId) {
        return jdbcTemplate.update(
                """
                UPDATE ai_knowledge_ontology_proposal
                SET status = 'APPLIED'
                WHERE knowledge_base_id = ? AND status = 'APPROVED'
                """,
                knowledgeBaseId);
    }

    /** 当前生效版本的 ID 与版本号。 */
    public record VersionRef(UUID versionId, int versionNo) {}

    /** 读取当前版本指针（MVCC 读，不加锁）；发布时据此判断 run 冻结版本是否落后。 */
    @Transactional(readOnly = true)
    public VersionRef currentVersion(Long knowledgeBaseId) {
        var versions =
                jdbcTemplate.query(
                        """
                        SELECT current_version_id, current_version_no
                        FROM ai_knowledge_ontology
                        WHERE knowledge_base_id = ?
                        """,
                        (rs, rowNum) -> new VersionRef(rs.getObject(1, UUID.class), rs.getInt(2)),
                        knowledgeBaseId);
        if (versions.isEmpty()) {
            throw new IllegalStateException("知识库缺少本体: " + knowledgeBaseId);
        }
        return versions.getFirst();
    }

    // ------------------------------------------------------------------ 本体向量

    /** 返回已有该模型向量的目标 ID，归一据此补齐缺失项。 */
    @Transactional(readOnly = true)
    public Set<UUID> findEmbeddedTargets(Long knowledgeBaseId, String targetKind, String modelId) {
        return Set.copyOf(
                jdbcTemplate.queryForList(
                        """
                        SELECT target_id FROM ai_knowledge_ontology_embedding
                        WHERE knowledge_base_id = ? AND target_kind = ? AND model_id = ?
                        """,
                        UUID.class,
                        knowledgeBaseId,
                        targetKind,
                        modelId));
    }

    /** 本体向量近邻：targetKind 为 ENTITY_TYPE / RELATION_TYPE / CANDIDATE。 */
    public record ScoredTarget(String targetKind, UUID targetId, double distance) {}

    /**
     * 在给定生效项与候选范围内按余弦距离召回最近的向量。生效项范围由调用方按 run 冻结快照给出，候选范围为同 kind 的 OBSERVING 候选。
     *
     * @param itemKind ENTITY_TYPE 或 RELATION_TYPE
     */
    @Transactional(readOnly = true)
    public List<ScoredTarget> findNearestTargets(
            Long knowledgeBaseId,
            String itemKind,
            Set<UUID> itemIds,
            Set<UUID> candidateIds,
            String modelId,
            float[] embedding,
            double maxDistance,
            int limit) {
        if (itemIds.isEmpty() && candidateIds.isEmpty()) {
            return List.of();
        }
        return jdbcTemplate.query(
                """
                SELECT target_kind, target_id, distance FROM (
                    SELECT e.target_kind, e.target_id, e.embedding <=> CAST(? AS vector) AS distance
                    FROM ai_knowledge_ontology_embedding e
                    WHERE e.knowledge_base_id = ? AND e.model_id = ?
                      AND ((e.target_kind = ? AND e.target_id = ANY(CAST(? AS uuid[])))
                           OR (e.target_kind = 'CANDIDATE' AND e.target_id = ANY(CAST(? AS uuid[]))))
                ) scored
                WHERE distance <= ?
                ORDER BY distance, target_id
                LIMIT ?
                """,
                (rs, rowNum) ->
                        new ScoredTarget(
                                rs.getString(1), rs.getObject(2, UUID.class), rs.getDouble(3)),
                vector(embedding),
                knowledgeBaseId,
                modelId,
                itemKind,
                uuidArray(itemIds),
                uuidArray(candidateIds),
                maxDistance,
                limit);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void insertEmbedding(
            Long knowledgeBaseId,
            String targetKind,
            UUID targetId,
            String modelId,
            float[] embedding) {
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_ontology_embedding
                    (knowledge_base_id, target_kind, target_id, model_id, embedding)
                VALUES (?, ?, ?, ?, CAST(? AS vector))
                ON CONFLICT (target_kind, target_id, model_id) DO NOTHING
                """,
                knowledgeBaseId,
                targetKind,
                targetId,
                modelId,
                vector(embedding));
    }

    // ------------------------------------------------------------------ 内部

    private static final String CANDIDATE_SELECT =
            """
            SELECT stable_id, kind, normalized_name, display_name, code_suggestion, definition,
                   parent_type_id, status, mapped_target_id, promoted_item_id, suspect_target_id,
                   blocked_reason, first_run_id
            FROM ai_knowledge_ontology_candidate
            """;

    private static final String PROPOSAL_SELECT =
            """
            SELECT stable_id, knowledge_base_id, change_type, target_kind, source_item_id, target_item_id,
                   payload::text, reason, impact::text, base_version_id, base_version_no, origin,
                   status, result_version_id, review_comment
            FROM ai_knowledge_ontology_proposal
            """;

    private static final String BACKFILL_SELECT =
            """
            SELECT b.stable_id, b.knowledge_base_id, b.target_version_id, v.version_no, b.trigger_key,
                   b.status, b.attempt
            FROM ai_knowledge_ontology_backfill b
            JOIN ai_knowledge_ontology_version v
              ON v.stable_id = b.target_version_id AND v.knowledge_base_id = b.knowledge_base_id
            WHERE b.stable_id = ?
            """;

    /** 由项表行构建快照：只含 ACTIVE 项；非生效实体类型与已合并关系类型沿重定向链解析到最终生效目标。 */
    static OntologySnapshot buildSnapshot(
            Long knowledgeBaseId,
            UUID versionId,
            int versionNo,
            List<EntityTypeRow> entityRows,
            List<RelationTypeRow> relationRows) {
        var entityById = new HashMap<UUID, EntityTypeRow>();
        entityRows.forEach(row -> entityById.put(row.id(), row));
        var entityTypes = new ArrayList<EntityTypeDef>();
        var protectedCodes = new HashSet<String>();
        for (var row : entityRows) {
            if (!ACTIVE.equals(row.status())) {
                continue;
            }
            String parentCode = null;
            if (row.parentId() != null) {
                var parent = entityById.get(row.parentId());
                if (parent == null || !ACTIVE.equals(parent.status())) {
                    throw new IllegalStateException("生效实体类型的父类型未生效: " + row.code());
                }
                parentCode = parent.code();
            }
            if (row.protectedType()) {
                protectedCodes.add(row.code());
            }
            entityTypes.add(
                    new EntityTypeDef(
                            row.id(),
                            row.code(),
                            row.displayName(),
                            row.definition(),
                            parentCode,
                            row.depth()));
        }
        var entityRedirects =
                redirects(
                        entityRows,
                        EntityTypeRow::id,
                        EntityTypeRow::code,
                        EntityTypeRow::status,
                        EntityTypeRow::redirectToId,
                        false);

        var relationTypes = new ArrayList<RelationTypeDef>();
        for (var row : relationRows) {
            if (!ACTIVE.equals(row.status())) {
                continue;
            }
            relationTypes.add(
                    new RelationTypeDef(
                            row.id(),
                            row.code(),
                            row.displayName(),
                            row.definition(),
                            constraintCodes(row.subjectTypeIds(), entityById, row.code()),
                            constraintCodes(row.objectTypeIds(), entityById, row.code()),
                            row.allowsEntityObject(),
                            row.allowsLiteralObject(),
                            row.symmetric(),
                            row.inverseDisplayName()));
        }
        var relationRedirects =
                redirects(
                        relationRows,
                        RelationTypeRow::id,
                        RelationTypeRow::code,
                        RelationTypeRow::status,
                        RelationTypeRow::redirectToId,
                        true);

        var snapshot =
                OntologySnapshot.create(
                        knowledgeBaseId,
                        versionId,
                        versionNo,
                        entityTypes,
                        relationTypes,
                        entityRedirects,
                        relationRedirects);
        // 项表的 depth 列必须与层级一致；同时校验成环、超深与 OTHER 作父类型
        var hierarchy = OntologyHierarchy.of(snapshot, protectedCodes);
        for (var type : snapshot.entityTypes()) {
            if (hierarchy.depth(type.code()) != type.depth()) {
                throw new IllegalStateException("实体类型 depth 与层级不一致: " + type.code());
            }
        }
        return snapshot;
    }

    private static <T> Map<String, String> redirects(
            List<T> rows,
            Function<T, UUID> id,
            Function<T, String> code,
            Function<T, String> status,
            Function<T, UUID> redirectTo,
            boolean skipUnresolved) {
        var codeById = new HashMap<UUID, String>();
        rows.forEach(row -> codeById.put(id.apply(row), code.apply(row)));
        var result = new TreeMap<String, String>();
        for (var entry :
                OntologyRedirectResolver.resolve(rows, id, status, redirectTo).entrySet()) {
            if (entry.getValue() == null) {
                // 关系类型链路终止于 DELETED：其事实回填为未归类，不登记重定向
                if (skipUnresolved) {
                    continue;
                }
                throw new IllegalStateException("本体重定向未指向生效项: " + codeById.get(entry.getKey()));
            }
            result.put(codeById.get(entry.getKey()), codeById.get(entry.getValue()));
        }
        return result;
    }

    private static Set<String> constraintCodes(
            Set<UUID> typeIds, Map<UUID, EntityTypeRow> entityById, String relationCode) {
        var codes = new HashSet<String>();
        for (var typeId : typeIds) {
            var type = entityById.get(typeId);
            if (type == null || !ACTIVE.equals(type.status())) {
                throw new IllegalStateException("关系类型约束引用了未生效的实体类型: " + relationCode);
            }
            codes.add(type.code());
        }
        return codes;
    }

    private void insertConstraints(
            Long knowledgeBaseId, UUID relationTypeId, RelationTypeDraft draft) {
        var rows = new ArrayList<Object[]>();
        draft.subjectTypeIds()
                .forEach(
                        typeId ->
                                rows.add(
                                        new Object[] {
                                            relationTypeId, knowledgeBaseId, "SUBJECT", typeId
                                        }));
        draft.objectTypeIds()
                .forEach(
                        typeId ->
                                rows.add(
                                        new Object[] {
                                            relationTypeId, knowledgeBaseId, "OBJECT", typeId
                                        }));
        if (rows.isEmpty()) {
            return;
        }
        jdbcTemplate.batchUpdate(
                """
                INSERT INTO ai_knowledge_relation_type_constraint
                    (relation_type_id, knowledge_base_id, role, entity_type_id)
                VALUES (?, ?, ?, ?)
                """,
                rows);
    }

    private static OntologySnapshot parseSnapshot(ResultSet rs) throws SQLException {
        return OntologySnapshot.parse(
                rs.getLong(1), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4));
    }

    private static CandidateRow candidate(ResultSet rs) throws SQLException {
        return new CandidateRow(
                rs.getObject(1, UUID.class),
                rs.getString(2),
                rs.getString(3),
                rs.getString(4),
                rs.getString(5),
                rs.getString(6),
                rs.getObject(7, UUID.class),
                rs.getString(8),
                rs.getObject(9, UUID.class),
                rs.getObject(10, UUID.class),
                rs.getObject(11, UUID.class),
                rs.getString(12),
                rs.getObject(13, UUID.class));
    }

    private static ProposalRow proposal(ResultSet rs) throws SQLException {
        return new ProposalRow(
                rs.getObject(1, UUID.class),
                rs.getLong(2),
                rs.getString(3),
                rs.getString(4),
                rs.getObject(5, UUID.class),
                rs.getObject(6, UUID.class),
                rs.getString(7),
                rs.getString(8),
                rs.getString(9),
                rs.getObject(10, UUID.class),
                rs.getInt(11),
                rs.getString(12),
                rs.getString(13),
                rs.getObject(14, UUID.class),
                rs.getString(15));
    }

    private static BackfillRow backfill(ResultSet rs) throws SQLException {
        return new BackfillRow(
                rs.getObject(1, UUID.class),
                rs.getLong(2),
                rs.getObject(3, UUID.class),
                rs.getInt(4),
                rs.getString(5),
                rs.getString(6),
                rs.getInt(7));
    }

    private static void requireRetiredStatus(String status) {
        if (!MERGED.equals(status) && !DELETED.equals(status)) {
            throw new IllegalArgumentException("只能置为 MERGED 或 DELETED: " + status);
        }
    }

    private static void requireUpdated(int updated, UUID id) {
        if (updated != 1) {
            throw new IllegalStateException("本体记录不存在或状态不允许变更: " + id);
        }
    }

    private static String truncate(String value) {
        return value == null || value.length() <= 2000 ? value : value.substring(0, 2000);
    }

    private static String uuidArray(Set<UUID> ids) {
        var builder = new StringBuilder("{");
        var first = true;
        for (var id : ids) {
            if (!first) {
                builder.append(',');
            }
            builder.append(id);
            first = false;
        }
        return builder.append('}').toString();
    }

    private static String vector(float[] values) {
        var builder = new StringBuilder("[");
        for (var index = 0; index < values.length; index++) {
            if (index > 0) {
                builder.append(',');
            }
            builder.append(values[index]);
        }
        return builder.append(']').toString();
    }
}
