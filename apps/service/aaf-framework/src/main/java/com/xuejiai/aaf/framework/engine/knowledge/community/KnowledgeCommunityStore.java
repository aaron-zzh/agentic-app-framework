package com.xuejiai.aaf.framework.engine.knowledge.community;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.enums.knowledge.DocumentStatusEnum;
import com.xuejiai.aaf.common.util.JsonUtils;

import lombok.RequiredArgsConstructor;

/**
 * 社区表的 JdbcTemplate 读写。
 *
 * <p>代际内的所有写入都以 {@code generation.id = ? AND lease_owner = ? AND status = 'BUILDING'} 为条件（fencing）：租约已被他人取得或代际已被放弃时写入
 * 0 行，调用方据此中止并回滚。
 */
@Component
@RequiredArgsConstructor
public class KnowledgeCommunityStore {

    private final JdbcTemplate jdbcTemplate;

    /** 计算目标：知识库配置与读取时的待重算标记。 */
    public Optional<BuildTarget> buildTarget(Long knowledgeBaseId) {
        return jdbcTemplate
                .query(
                        """
                        SELECT id, stable_id, owner_id, community_enabled, community_stale_at,
                               COALESCE(CAST(org_id AS text), 'system')
                        FROM ai_knowledge_base
                        WHERE id = ? AND deleted = false
                        """,
                        (rs, rowNum) ->
                                new BuildTarget(
                                        rs.getLong(1),
                                        rs.getObject(2, UUID.class),
                                        rs.getObject(3, Long.class),
                                        rs.getBoolean(4),
                                        rs.getTimestamp(5),
                                        rs.getString(6)),
                        knowledgeBaseId)
                .stream()
                .findFirst();
    }

    /**
     * 待重算且可认领的知识库：已开启社区、标记满防抖时长、无待处理或处理中文档、无未完成图投影 outbox、NEO4J 投影已追平（非重建中且水位一致）。
     */
    public List<StaleBase> findStaleBases(Duration debounce, int limit) {
        return jdbcTemplate.query(
                """
                SELECT b.id, b.community_stale_at
                FROM ai_knowledge_base b
                WHERE b.deleted = false AND b.community_enabled
                  AND b.community_stale_at IS NOT NULL
                  AND b.community_stale_at <= CURRENT_TIMESTAMP - make_interval(secs => ?)
                  AND NOT EXISTS (
                      SELECT 1 FROM ai_knowledge_document d
                      WHERE d.knowledge_base_id = b.id AND d.deleted = false
                        AND d.status IN (?, ?))
                  AND NOT EXISTS (
                      SELECT 1 FROM ai_knowledge_graph_outbox o
                      WHERE o.knowledge_base_id = b.id AND o.status IN ('PENDING', 'PROCESSING'))
                  AND EXISTS (
                      SELECT 1 FROM ai_knowledge_projection_checkpoint c
                      WHERE c.knowledge_base_id = b.id AND c.projection_kind = 'NEO4J'
                        AND c.status = 'READY'
                        AND c.desired_watermark = c.applied_watermark
                        AND c.desired_watermark = b.projection_watermark)
                ORDER BY b.community_stale_at
                LIMIT ?
                """,
                (rs, rowNum) -> new StaleBase(rs.getLong(1), rs.getTimestamp(2)),
                (double) debounce.toSeconds(),
                DocumentStatusEnum.PENDING.getCode(),
                DocumentStatusEnum.PROCESSING.getCode(),
                limit);
    }

    /** 按读取值 CAS 清除待重算标记；期间又有图变更时保留。 */
    public boolean clearStale(Long knowledgeBaseId, Timestamp staleAt) {
        return jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_base SET community_stale_at = NULL
                        WHERE id = ? AND community_stale_at IS NOT DISTINCT FROM CAST(? AS timestamp)
                        """,
                        knowledgeBaseId,
                        staleAt)
                == 1;
    }

    /** 上次发布以来的失败次数与最近失败时间；发布时清理 FAILED 代际，因此全部 FAILED 行都在上次发布之后。 */
    public RecentFailures recentFailures(Long knowledgeBaseId) {
        return jdbcTemplate.queryForObject(
                """
                SELECT COUNT(*), MAX(started_at)
                FROM ai_knowledge_community_generation
                WHERE knowledge_base_id = ? AND status = 'FAILED'
                """,
                (rs, rowNum) -> {
                    var last = rs.getTimestamp(2);
                    return new RecentFailures(rs.getInt(1), last == null ? null : last.toInstant());
                },
                knowledgeBaseId);
    }

    /**
     * 当前有效的已归类实体事实及其证据，与 Neo4j 投影口径一致：证据属于文档当前生效代际、焦点分块启用、断言当前有效。
     */
    public List<FactEvidence> currentFactEvidence(Long knowledgeBaseId) {
        return jdbcTemplate.query(
                """
                SELECT f.fact_key, f.subject_entity_id, f.object_entity_id,
                       e.id, e.focus_chunk_id, e.document_id
                FROM ai_knowledge_fact f
                JOIN ai_knowledge_fact_evidence assertion ON assertion.fact_id = f.id
                JOIN ai_knowledge_evidence e ON e.id = assertion.evidence_id
                JOIN ai_knowledge_document d ON d.active_run_id = e.run_id AND d.deleted = false
                JOIN ai_knowledge_chunk ec ON ec.stable_id = e.focus_chunk_id AND ec.enabled
                WHERE f.knowledge_base_id = ?
                  AND f.object_kind = 'ENTITY' AND f.classification = 'CLASSIFIED'
                  AND assertion.recorded_at IS NOT NULL
                  AND assertion.expired_at IS NULL
                  AND (assertion.valid_at IS NULL
                       OR assertion.valid_at <= CURRENT_TIMESTAMP)
                  AND (assertion.invalid_at IS NULL
                       OR assertion.invalid_at > CURRENT_TIMESTAMP)
                """,
                (rs, rowNum) ->
                        new FactEvidence(
                                rs.getString(1),
                                rs.getObject(2, UUID.class),
                                rs.getObject(3, UUID.class),
                                rs.getObject(4, UUID.class),
                                rs.getObject(5, UUID.class),
                                rs.getLong(6)),
                knowledgeBaseId);
    }

    /** 放弃租约丢失遗留的 BUILDING 代际；调用方须已持有当前租约。 */
    public int abandonBuilding(Long knowledgeBaseId) {
        return jdbcTemplate.update(
                """
                UPDATE ai_knowledge_community_generation
                SET status = 'FAILED', error = '租约丢失，遗留构建已放弃'
                WHERE knowledge_base_id = ? AND status = 'BUILDING'
                """,
                knowledgeBaseId);
    }

    /** 认领 BUILDING 代际；部分唯一索引保证每库只有一个 BUILDING。 */
    public long claimGeneration(Long knowledgeBaseId, long fencingToken) {
        return jdbcTemplate.queryForObject(
                """
                INSERT INTO ai_knowledge_community_generation
                    (knowledge_base_id, status, lease_owner)
                VALUES (?, 'BUILDING', ?)
                RETURNING id
                """,
                Long.class,
                knowledgeBaseId,
                fencingToken);
    }

    /** 按 (知识库, 层级, member_hash) 复用或新建社区身份，返回每行的 id 与是否新建。 */
    public List<CommunityIdentity> upsertCommunities(
            long generationId, long fencingToken, List<CommunityKey> keys) {
        if (keys.isEmpty()) {
            return List.of();
        }
        var identities =
                jdbcTemplate.query(
                        """
                        INSERT INTO ai_knowledge_community
                            (knowledge_base_id, level, member_hash, member_count)
                        SELECT g.knowledge_base_id, x.level, x.member_hash, x.member_count
                        FROM ai_knowledge_community_generation g
                        CROSS JOIN unnest(CAST(? AS integer[]), CAST(? AS varchar[]),
                                          CAST(? AS integer[]))
                             AS x(level, member_hash, member_count)
                        WHERE g.id = ? AND g.lease_owner = ? AND g.status = 'BUILDING'
                        ON CONFLICT (knowledge_base_id, level, member_hash)
                        DO UPDATE SET updated_at = CURRENT_TIMESTAMP
                        RETURNING id, level, member_hash, (xmax = 0)
                        """,
                        (rs, rowNum) ->
                                new CommunityIdentity(
                                        rs.getLong(1),
                                        rs.getInt(2),
                                        rs.getString(3),
                                        rs.getBoolean(4)),
                        array(keys.stream().map(CommunityKey::level).toList()),
                        array(keys.stream().map(CommunityKey::memberHash).toList()),
                        array(keys.stream().map(CommunityKey::memberCount).toList()),
                        generationId,
                        fencingToken);
        requireFenced(identities.size(), keys.size());
        return identities;
    }

    /** 写入代际内社区与上层父社区；摘要版本由摘要阶段回填。 */
    public void insertMemberships(
            long generationId, long fencingToken, List<MembershipRow> memberships) {
        if (memberships.isEmpty()) {
            return;
        }
        var inserted =
                jdbcTemplate.update(
                        """
                        INSERT INTO ai_knowledge_community_membership
                            (generation_id, knowledge_base_id, community_id, parent_community_id)
                        SELECT g.id, g.knowledge_base_id, x.community_id, x.parent_community_id
                        FROM ai_knowledge_community_generation g
                        CROSS JOIN unnest(CAST(? AS bigint[]), CAST(? AS bigint[]))
                             AS x(community_id, parent_community_id)
                        WHERE g.id = ? AND g.lease_owner = ? AND g.status = 'BUILDING'
                        """,
                        array(memberships.stream().map(MembershipRow::communityId).toList()),
                        array(memberships.stream().map(MembershipRow::parentCommunityId).toList()),
                        generationId,
                        fencingToken);
        requireFenced(inserted, memberships.size());
    }

    public void insertEntityCommunities(
            long generationId, long fencingToken, List<EntityCommunityRow> rows) {
        if (rows.isEmpty()) {
            return;
        }
        var inserted =
                jdbcTemplate.update(
                        """
                        INSERT INTO ai_knowledge_entity_community
                            (generation_id, knowledge_base_id, entity_id, level, community_id)
                        SELECT g.id, g.knowledge_base_id, x.entity_id, x.level, x.community_id
                        FROM ai_knowledge_community_generation g
                        CROSS JOIN unnest(CAST(? AS uuid[]), CAST(? AS integer[]),
                                          CAST(? AS bigint[]))
                             AS x(entity_id, level, community_id)
                        WHERE g.id = ? AND g.lease_owner = ? AND g.status = 'BUILDING'
                        """,
                        array(rows.stream().map(EntityCommunityRow::entityId).toList()),
                        array(rows.stream().map(EntityCommunityRow::level).toList()),
                        array(rows.stream().map(EntityCommunityRow::communityId).toList()),
                        generationId,
                        fencingToken);
        requireFenced(inserted, rows.size());
    }

    /** 写入底层社区的分块映射；chunk_id 为分块 stable_id（即 evidence.focus_chunk_id）。 */
    public void insertCommunityChunks(
            long generationId, long fencingToken, List<CommunityChunkRow> rows) {
        if (rows.isEmpty()) {
            return;
        }
        var inserted =
                jdbcTemplate.update(
                        """
                        INSERT INTO ai_knowledge_community_chunk
                            (generation_id, knowledge_base_id, community_id, chunk_id, document_id)
                        SELECT g.id, g.knowledge_base_id, x.community_id, x.chunk_id, x.document_id
                        FROM ai_knowledge_community_generation g
                        CROSS JOIN unnest(CAST(? AS bigint[]), CAST(? AS uuid[]),
                                          CAST(? AS bigint[]))
                             AS x(community_id, chunk_id, document_id)
                        WHERE g.id = ? AND g.lease_owner = ? AND g.status = 'BUILDING'
                        """,
                        array(rows.stream().map(CommunityChunkRow::communityId).toList()),
                        array(rows.stream().map(CommunityChunkRow::chunkId).toList()),
                        array(rows.stream().map(CommunityChunkRow::documentId).toList()),
                        generationId,
                        fencingToken);
        requireFenced(inserted, rows.size());
    }

    /**
     * 发布代际：旧 PUBLISHED 置 SUPERSEDED，本代际置 PUBLISHED；须在调用方事务内执行，失去租约时抛出异常回滚。
     *
     * <p>待重算标记按读取值条件清空；清空成功（计算期间无新变更）时才把本代际包含的 STALE 社区恢复 ACTIVE，否则保留 STALE 等下一轮重算。
     */
    public void publish(
            Long knowledgeBaseId,
            long generationId,
            long fencingToken,
            int levelCount,
            int communityCount,
            Timestamp staleAt) {
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_community_generation
                SET status = 'SUPERSEDED'
                WHERE knowledge_base_id = ? AND status = 'PUBLISHED'
                  AND EXISTS (
                      SELECT 1 FROM ai_knowledge_community_generation building
                      WHERE building.id = ? AND building.lease_owner = ?
                        AND building.status = 'BUILDING')
                """,
                knowledgeBaseId,
                generationId,
                fencingToken);
        var published =
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_community_generation
                        SET status = 'PUBLISHED', published_at = CURRENT_TIMESTAMP,
                            level_count = ?, community_count = ?, error = NULL
                        WHERE id = ? AND lease_owner = ? AND status = 'BUILDING'
                        """,
                        levelCount,
                        communityCount,
                        generationId,
                        fencingToken);
        requireFenced(published, 1);
        var cleared =
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_base SET community_stale_at = NULL
                        WHERE id = ? AND community_stale_at IS NOT DISTINCT FROM CAST(? AS timestamp)
                        """,
                        knowledgeBaseId,
                        staleAt);
        if (cleared == 1) {
            jdbcTemplate.update(
                    """
                    UPDATE ai_knowledge_community c
                    SET status = 'ACTIVE', stale_reason = NULL, updated_at = CURRENT_TIMESTAMP
                    FROM ai_knowledge_community_membership m
                    WHERE m.generation_id = ? AND m.community_id = c.id AND c.status = 'STALE'
                    """,
                    generationId);
        }
    }

    /**
     * 发布后清理：删除 FAILED 代际与超出保留数的 SUPERSEDED 代际（级联删除映射），再删除不再被任何代际引用的摘要版本与社区身份（摘要向量随摘要级联删除）。
     */
    public void cleanup(Long knowledgeBaseId, int retainedGenerations) {
        jdbcTemplate.update(
                """
                DELETE FROM ai_knowledge_community_generation
                WHERE knowledge_base_id = ?
                  AND (status = 'FAILED'
                       OR (status = 'SUPERSEDED' AND id NOT IN (
                           SELECT id FROM ai_knowledge_community_generation
                           WHERE knowledge_base_id = ? AND status IN ('PUBLISHED', 'SUPERSEDED')
                           ORDER BY published_at DESC, id DESC
                           LIMIT ?)))
                """,
                knowledgeBaseId,
                knowledgeBaseId,
                retainedGenerations);
        jdbcTemplate.update(
                """
                DELETE FROM ai_knowledge_community_summary s
                WHERE s.knowledge_base_id = ?
                  AND NOT EXISTS (
                      SELECT 1 FROM ai_knowledge_community_membership m WHERE m.summary_id = s.id)
                """,
                knowledgeBaseId);
        jdbcTemplate.update(
                """
                DELETE FROM ai_knowledge_community c
                WHERE c.knowledge_base_id = ?
                  AND NOT EXISTS (
                      SELECT 1 FROM ai_knowledge_community_membership m
                      WHERE m.community_id = c.id OR m.parent_community_id = c.id)
                  AND NOT EXISTS (
                      SELECT 1 FROM ai_knowledge_entity_community ec WHERE ec.community_id = c.id)
                  AND NOT EXISTS (
                      SELECT 1 FROM ai_knowledge_community_chunk cc WHERE cc.community_id = c.id)
                """,
                knowledgeBaseId);
    }

    /** 本代际置 FAILED；已被放弃或失去租约时不更新。 */
    public boolean fail(long generationId, long fencingToken, String error) {
        return jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_community_generation
                        SET status = 'FAILED', error = ?
                        WHERE id = ? AND lease_owner = ? AND status = 'BUILDING'
                        """,
                        truncate(error),
                        generationId,
                        fencingToken)
                == 1;
    }

    // ------------------------------------------------------------------ 摘要版本与向量

    /** 指定社区在当前提示词指纹下已有的摘要版本；调用方再按 summary_input_digest 判定能否复用。 */
    public List<SummaryRow> findSummaries(
            Long knowledgeBaseId, String promptDigest, Collection<Long> communityIds) {
        if (communityIds.isEmpty()) {
            return List.of();
        }
        return jdbcTemplate.query(
                """
                SELECT id, community_id, summary_input_digest, title, summary,
                       CAST(key_entities AS text), rating
                FROM ai_knowledge_community_summary
                WHERE knowledge_base_id = ? AND prompt_digest = ?
                  AND community_id = ANY(CAST(? AS bigint[]))
                """,
                (rs, rowNum) ->
                        new SummaryRow(
                                rs.getLong(1),
                                rs.getLong(2),
                                rs.getString(3),
                                rs.getString(4),
                                rs.getString(5),
                                JsonUtils.parseArray(rs.getString(6), String.class),
                                rs.getObject(7, Double.class)),
                knowledgeBaseId,
                promptDigest,
                array(communityIds));
    }

    /**
     * 写入摘要版本并返回其 id；同一 (社区, 输入摘要, 提示词指纹) 已存在时返回已有版本。须在调用方事务内与结算一起执行；代际已失去租约时抛出异常回滚。
     */
    public long insertSummary(long generationId, long fencingToken, NewSummary summary) {
        var inserted =
                jdbcTemplate.query(
                        """
                        INSERT INTO ai_knowledge_community_summary
                            (community_id, knowledge_base_id, summary_input_digest, prompt_digest,
                             title, summary, key_entities, rating, model_id)
                        SELECT CAST(? AS bigint), g.knowledge_base_id, CAST(? AS varchar),
                               CAST(? AS varchar), CAST(? AS varchar), CAST(? AS text),
                               CAST(? AS jsonb), CAST(? AS double precision), CAST(? AS varchar)
                        FROM ai_knowledge_community_generation g
                        WHERE g.id = ? AND g.lease_owner = ? AND g.status = 'BUILDING'
                        ON CONFLICT (community_id, summary_input_digest, prompt_digest) DO NOTHING
                        RETURNING id
                        """,
                        (rs, rowNum) -> rs.getLong(1),
                        summary.communityId(),
                        summary.summaryInputDigest(),
                        summary.promptDigest(),
                        summary.title(),
                        summary.summary(),
                        JsonUtils.toJsonString(summary.keyEntities()),
                        summary.rating(),
                        summary.modelId(),
                        generationId,
                        fencingToken);
        if (!inserted.isEmpty()) {
            return inserted.getFirst();
        }
        var existing =
                jdbcTemplate.query(
                        """
                        SELECT s.id
                        FROM ai_knowledge_community_summary s
                        JOIN ai_knowledge_community_generation g
                          ON g.knowledge_base_id = s.knowledge_base_id
                        WHERE s.community_id = ? AND s.summary_input_digest = ?
                          AND s.prompt_digest = ?
                          AND g.id = ? AND g.lease_owner = ? AND g.status = 'BUILDING'
                        """,
                        (rs, rowNum) -> rs.getLong(1),
                        summary.communityId(),
                        summary.summaryInputDigest(),
                        summary.promptDigest(),
                        generationId,
                        fencingToken);
        if (existing.isEmpty()) {
            throw new IllegalStateException("社区代际已失去租约或不再处于构建中");
        }
        return existing.getFirst();
    }

    /** 已有指定向量模型向量的摘要版本 id。 */
    public Set<Long> embeddedSummaryIds(
            Long knowledgeBaseId, String modelId, Collection<Long> summaryIds) {
        if (summaryIds.isEmpty()) {
            return Set.of();
        }
        return Set.copyOf(
                jdbcTemplate.query(
                        """
                        SELECT summary_id
                        FROM ai_knowledge_community_summary_embedding
                        WHERE knowledge_base_id = ? AND model_id = ?
                          AND summary_id = ANY(CAST(? AS bigint[]))
                        """,
                        (rs, rowNum) -> rs.getLong(1),
                        knowledgeBaseId,
                        modelId,
                        array(summaryIds)));
    }

    /** 写入摘要向量；同一摘要版本与模型已有向量时不覆盖。 */
    public void insertSummaryEmbedding(
            long summaryId, Long knowledgeBaseId, String modelId, float[] embedding) {
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_community_summary_embedding
                    (summary_id, knowledge_base_id, model_id, embedding)
                VALUES (?, ?, ?, CAST(? AS vector))
                ON CONFLICT (summary_id, model_id) DO NOTHING
                """,
                summaryId,
                knowledgeBaseId,
                modelId,
                vector(embedding));
    }

    /** 回填代际内社区引用的摘要版本。 */
    public void assignSummaries(
            long generationId, long fencingToken, List<SummaryAssignment> assignments) {
        if (assignments.isEmpty()) {
            return;
        }
        var updated =
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_community_membership m
                        SET summary_id = x.summary_id
                        FROM ai_knowledge_community_generation g,
                             unnest(CAST(? AS bigint[]), CAST(? AS bigint[]))
                                 AS x(community_id, summary_id)
                        WHERE g.id = ? AND g.lease_owner = ? AND g.status = 'BUILDING'
                          AND m.generation_id = g.id AND m.community_id = x.community_id
                        """,
                        array(assignments.stream().map(SummaryAssignment::communityId).toList()),
                        array(assignments.stream().map(SummaryAssignment::summaryId).toList()),
                        generationId,
                        fencingToken);
        requireFenced(updated, assignments.size());
    }

    /** 摘要输入用的实体名称、类型与描述。 */
    public Map<UUID, EntityProfile> entityProfiles(Long knowledgeBaseId, Collection<UUID> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        var profiles = new HashMap<UUID, EntityProfile>();
        jdbcTemplate.query(
                """
                SELECT e.id, e.canonical_name, t.display_name, e.description
                FROM ai_knowledge_entity e
                LEFT JOIN ai_knowledge_entity_type t
                  ON t.id = e.entity_type_id AND t.knowledge_base_id = e.knowledge_base_id
                WHERE e.knowledge_base_id = ? AND e.id = ANY(CAST(? AS uuid[]))
                """,
                (RowCallbackHandler)
                        rs ->
                                profiles.put(
                                        rs.getObject(1, UUID.class),
                                        new EntityProfile(
                                                rs.getString(2), rs.getString(3), rs.getString(4))),
                knowledgeBaseId,
                array(ids));
        return profiles;
    }

    /** 摘要输入用的事实：主语、关系展示名（未归类时为谓词写法）与宾语名称。 */
    public List<FactDetail> factDetails(Long knowledgeBaseId, Collection<String> factKeys) {
        if (factKeys.isEmpty()) {
            return List.of();
        }
        return jdbcTemplate.query(
                """
                SELECT f.fact_key, f.subject_entity_id, s.canonical_name,
                       COALESCE(r.display_name, f.predicate_text),
                       f.object_entity_id, o.canonical_name
                FROM ai_knowledge_fact f
                JOIN ai_knowledge_entity s ON s.id = f.subject_entity_id
                JOIN ai_knowledge_entity o ON o.id = f.object_entity_id
                LEFT JOIN ai_knowledge_relation_type r
                  ON r.id = f.relation_type_id AND r.knowledge_base_id = f.knowledge_base_id
                WHERE f.knowledge_base_id = ? AND f.fact_key = ANY(CAST(? AS varchar[]))
                """,
                (rs, rowNum) ->
                        new FactDetail(
                                rs.getString(1),
                                rs.getObject(2, UUID.class),
                                rs.getString(3),
                                rs.getString(4),
                                rs.getObject(5, UUID.class),
                                rs.getString(6)),
                knowledgeBaseId,
                array(factKeys));
    }

    private void requireFenced(int affected, int expected) {
        if (affected != expected) {
            throw new IllegalStateException("社区代际已失去租约或不再处于构建中");
        }
    }

    /** PostgreSQL 数组字面量；元素只有数字、UUID、十六进制摘要与 null，无需转义。 */
    private String array(Collection<?> values) {
        var items = new ArrayList<String>(values.size());
        values.forEach(value -> items.add(value == null ? "NULL" : value.toString()));
        return "{" + String.join(",", items) + "}";
    }

    private String truncate(String value) {
        return value == null || value.length() <= 2000 ? value : value.substring(0, 2000);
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

    public record BuildTarget(
            Long id,
            UUID stableId,
            Long ownerId,
            boolean communityEnabled,
            Timestamp staleAt,
            String tenantId) {}

    public record RecentFailures(int count, Instant lastFailedAt) {}

    /** 待重算知识库：内部 id 与读取时的待重算标记。 */
    public record StaleBase(Long id, Timestamp staleAt) {}

    public record FactEvidence(
            String factKey,
            UUID subjectId,
            UUID objectId,
            UUID evidenceId,
            UUID chunkId,
            Long documentId) {}

    public record CommunityKey(int level, String memberHash, int memberCount) {}

    public record CommunityIdentity(long id, int level, String memberHash, boolean created) {}

    public record MembershipRow(Long communityId, Long parentCommunityId) {}

    public record EntityCommunityRow(UUID entityId, int level, Long communityId) {}

    public record CommunityChunkRow(Long communityId, UUID chunkId, Long documentId) {}

    public record SummaryRow(
            long id,
            long communityId,
            String summaryInputDigest,
            String title,
            String summary,
            List<String> keyEntities,
            Double rating) {}

    public record NewSummary(
            long communityId,
            String summaryInputDigest,
            String promptDigest,
            String title,
            String summary,
            List<String> keyEntities,
            Double rating,
            String modelId) {}

    public record SummaryAssignment(Long communityId, Long summaryId) {}

    public record EntityProfile(String name, String type, String description) {}

    public record FactDetail(
            String factKey,
            UUID subjectId,
            String subjectName,
            String relation,
            UUID objectId,
            String objectName) {}
}
