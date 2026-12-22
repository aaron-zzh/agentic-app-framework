package com.xuejiai.aaf.module.sdoc.job;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.JsonUtils;

import lombok.RequiredArgsConstructor;

/** {@code sdoc_job} 的读写（JdbcTemplate，与文档引擎其余表一致）。状态迁移都带前置状态条件，并发下以影响行数判定是否成功；事务由调用方控制。 */
@Component
@RequiredArgsConstructor
public class SdocJobStore {

    private static final String SELECT =
            """
            SELECT j.id, j.uid, j.kind, j.target_doc_id, d.uid AS target_doc_uid, j.input::text AS input,
                   j.status, j.attempt, j.progress, j.step, j.result::text AS result, j.report::text AS report,
                   j.failure_code, j.failure_detail, j.org_id, j.workspace_id, j.owner_id, j.create_time, j.update_time
            FROM sdoc_job j
            LEFT JOIN sdoc_doc d ON d.id = j.target_doc_id
            """;

    private final NamedParameterJdbcTemplate jdbcTemplate;

    /**
     * 新建任务（PENDING）；同一所有者的幂等键已存在时不插入。
     *
     * @return 该幂等键对应的任务（新插入的或已有的）
     */
    public SdocJobRow insertIfAbsent(
            UUID uid,
            String kind,
            Long targetDocId,
            Map<String, Object> input,
            String idempotencyKey,
            Long orgId,
            Long workspaceId,
            long ownerId) {
        var params =
                new MapSqlParameterSource()
                        .addValue("uid", uid)
                        .addValue("kind", kind)
                        .addValue("targetDocId", targetDocId)
                        .addValue("input", JsonUtils.toJsonString(input))
                        .addValue("key", idempotencyKey)
                        .addValue("orgId", orgId)
                        .addValue("workspaceId", workspaceId)
                        .addValue("ownerId", ownerId);
        jdbcTemplate.update(
                """
                INSERT INTO sdoc_job (uid, kind, target_doc_id, input, idempotency_key, org_id, workspace_id, owner_id)
                VALUES (:uid, :kind, :targetDocId, CAST(:input AS JSONB), :key, :orgId, :workspaceId, :ownerId)
                ON CONFLICT (owner_id, idempotency_key) DO NOTHING
                """,
                params);
        return jdbcTemplate
                .query(
                        SELECT + " WHERE j.owner_id = :ownerId AND j.idempotency_key = :key",
                        params,
                        SdocJobStore::mapRow)
                .getFirst();
    }

    public Optional<SdocJobRow> findByUid(UUID uid) {
        return jdbcTemplate
                .query(
                        SELECT + " WHERE j.uid = :uid",
                        new MapSqlParameterSource("uid", uid),
                        SdocJobStore::mapRow)
                .stream()
                .findFirst();
    }

    /** 本人最近的任务，新的在前；kinds 为空时不限种类，active 时只列未结束的。 */
    public List<SdocJobRow> listByOwner(
            long ownerId, Collection<String> kinds, boolean active, int limit) {
        var sql = new StringBuilder(SELECT).append(" WHERE j.owner_id = :ownerId");
        var params =
                new MapSqlParameterSource().addValue("ownerId", ownerId).addValue("limit", limit);
        if (kinds != null && !kinds.isEmpty()) {
            sql.append(" AND j.kind IN (:kinds)");
            params.addValue("kinds", kinds);
        }
        if (active) {
            sql.append(" AND j.status IN ('PENDING', 'RUNNING')");
        }
        sql.append(" ORDER BY j.create_time DESC, j.id DESC LIMIT :limit");
        return jdbcTemplate.query(sql.toString(), params, SdocJobStore::mapRow);
    }

    /**
     * 本人对该文档成功的导出任务（AAF-148 视频视图），新的在前；只取结果中有 fileId 的。
     *
     * @param ownerId 任务所有者（成片是所有者的平台文件，他人读不到）
     */
    public List<SdocJobRow> listSucceededExports(long ownerId, long targetDocId, int limit) {
        return jdbcTemplate.query(
                SELECT
                        + " WHERE j.owner_id = :ownerId AND j.target_doc_id = :docId"
                        + " AND j.kind = :kind AND j.status = 'SUCCEEDED'"
                        + " AND j.result ->> 'fileId' IS NOT NULL"
                        + " ORDER BY j.create_time DESC, j.id DESC LIMIT :limit",
                new MapSqlParameterSource()
                        .addValue("ownerId", ownerId)
                        .addValue("docId", targetDocId)
                        .addValue("kind", SdocJobKind.EXPORT)
                        .addValue("limit", limit),
                SdocJobStore::mapRow);
    }

    /** 这些文档中本人有成功导出成片的（AAF-148 系列目录判断「有视频」）。 */
    public Set<Long> docIdsWithSucceededExport(long ownerId, Collection<Long> docIds) {
        if (docIds.isEmpty()) {
            return Set.of();
        }
        return new HashSet<>(
                jdbcTemplate.queryForList(
                        """
                        SELECT DISTINCT target_doc_id FROM sdoc_job
                        WHERE owner_id = :ownerId AND target_doc_id IN (:docIds)
                          AND kind = :kind AND status = 'SUCCEEDED' AND result ->> 'fileId' IS NOT NULL
                        """,
                        new MapSqlParameterSource()
                                .addValue("ownerId", ownerId)
                                .addValue("docIds", docIds)
                                .addValue("kind", SdocJobKind.EXPORT),
                        Long.class));
    }

    public String status(long id) {
        return jdbcTemplate.queryForObject(
                "SELECT status FROM sdoc_job WHERE id = :id",
                new MapSqlParameterSource("id", id),
                String.class);
    }

    /** PENDING → RUNNING；返回是否领取成功（已取消或已在执行时为 false）。 */
    public boolean markRunning(long id) {
        return transition(
                id,
                "status = 'RUNNING', progress = 0, step = NULL, failure_code = NULL, failure_detail = NULL",
                "status = 'PENDING'",
                new MapSqlParameterSource());
    }

    /** 只在执行中更新进度。 */
    public void updateProgress(long id, int progress, String step) {
        transition(
                id,
                "progress = :progress, step = :step",
                "status = 'RUNNING'",
                new MapSqlParameterSource()
                        .addValue("progress", Math.clamp(progress, 0, 100))
                        .addValue("step", truncate(step, 100)));
    }

    /** RUNNING → SUCCEEDED，写结果。 */
    public boolean markSucceeded(long id, SdocJobOutcome outcome) {
        return transition(
                id,
                """
                status = 'SUCCEEDED', progress = 100, step = NULL,
                target_doc_id = COALESCE(:targetDocId, target_doc_id),
                result = CAST(:result AS JSONB), report = CAST(:report AS JSONB)\
                """,
                "status = 'RUNNING'",
                new MapSqlParameterSource()
                        .addValue("targetDocId", outcome.targetDocId())
                        .addValue("result", json(outcome.result()))
                        .addValue("report", json(outcome.report())));
    }

    /**
     * 向已成功任务的报告合并键值（AAF-144 #14419，如串联停止 {@code chainStopped}）：报告不是对象时按空对象合并；不发事件。
     *
     * @return 是否更新（任务不是成功状态时为 false）
     */
    public boolean mergeReport(long id, Map<String, Object> patch) {
        return transition(
                id,
                """
                report = (CASE WHEN jsonb_typeof(report) = 'object' THEN report ELSE '{}'::jsonb END)
                         || CAST(:patch AS JSONB)\
                """,
                "status = 'SUCCEEDED'",
                new MapSqlParameterSource().addValue("patch", json(patch)));
    }

    /** 执行中保存了中间结果（如已写入的版本号），重试时据此跳过已完成的步骤。 */
    public void saveResult(long id, Long targetDocId, Map<String, Object> result) {
        transition(
                id,
                "target_doc_id = COALESCE(:targetDocId, target_doc_id), result = CAST(:result AS JSONB)",
                "status = 'RUNNING'",
                new MapSqlParameterSource()
                        .addValue("targetDocId", targetDocId)
                        .addValue("result", json(result)));
    }

    /** RUNNING → FAILED。 */
    public boolean markFailed(long id, String code, String detail) {
        return transition(
                id,
                "status = 'FAILED', step = NULL, failure_code = :code, failure_detail = :detail",
                "status = 'RUNNING'",
                new MapSqlParameterSource()
                        .addValue("code", truncate(code, 64))
                        .addValue("detail", truncate(detail, 1000)));
    }

    /** PENDING / RUNNING → CANCELLED。 */
    public boolean cancel(long id) {
        return transition(
                id,
                "status = 'CANCELLED', step = NULL",
                "status IN ('PENDING', 'RUNNING')",
                new MapSqlParameterSource());
    }

    /** FAILED / CANCELLED → PENDING，执行次数加一；保留 result，重试时跳过已完成的步骤。 */
    public boolean resetForRetry(long id) {
        return transition(
                id,
                "status = 'PENDING', attempt = attempt + 1, progress = 0, step = NULL,"
                        + " failure_code = NULL, failure_detail = NULL",
                "status IN ('FAILED', 'CANCELLED')",
                new MapSqlParameterSource());
    }

    private boolean transition(
            long id, String set, String precondition, MapSqlParameterSource params) {
        params.addValue("id", id);
        return jdbcTemplate.update(
                        "UPDATE sdoc_job SET "
                                + set
                                + ", version = version + 1, update_time = CURRENT_TIMESTAMP"
                                + " WHERE id = :id AND "
                                + precondition,
                        params)
                > 0;
    }

    @SuppressWarnings("unchecked")
    private static SdocJobRow mapRow(ResultSet rs, int rowNum) throws SQLException {
        return new SdocJobRow(
                rs.getLong("id"),
                rs.getObject("uid", UUID.class),
                rs.getString("kind"),
                rs.getObject("target_doc_id", Long.class),
                rs.getObject("target_doc_uid", UUID.class),
                (Map<String, Object>) JsonUtils.parseObject(rs.getString("input"), Map.class),
                rs.getString("status"),
                rs.getInt("attempt"),
                rs.getInt("progress"),
                rs.getString("step"),
                (Map<String, Object>) JsonUtils.parseObject(rs.getString("result"), Map.class),
                JsonUtils.parseObject(rs.getString("report"), Object.class),
                rs.getString("failure_code"),
                rs.getString("failure_detail"),
                rs.getObject("org_id", Long.class),
                rs.getObject("workspace_id", Long.class),
                rs.getLong("owner_id"),
                rs.getTimestamp("create_time").toInstant(),
                rs.getTimestamp("update_time").toInstant());
    }

    private static String json(Object value) {
        return value == null ? null : JsonUtils.toJsonString(value);
    }

    private static String truncate(String value, int max) {
        return value == null || value.length() <= max ? value : value.substring(0, max);
    }
}
