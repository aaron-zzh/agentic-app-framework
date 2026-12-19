package com.xuejiai.aaf.autodev.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import com.xuejiai.aaf.autodev.config.AutodevDatabase;
import com.xuejiai.aaf.autodev.model.DevPermission;
import com.xuejiai.aaf.autodev.model.PermissionDecision;
import com.xuejiai.aaf.autodev.model.PermissionKind;

import lombok.RequiredArgsConstructor;

/** 授权请求的持久化。以会话内的 {@code askId} 为唯一键，{@code toolCallId} 会重复，不能作键。 */
@Repository
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevPermissionRepository {

    private static final String COLUMNS =
            """
            id, session_id, ask_id, tool_call_id, kind, CAST(request AS text) AS request,
            decision, decided_by, option_id, decided_at, created_at, updated_at""";

    private static final RowMapper<DevPermission> MAPPER = DevPermissionRepository::map;

    private final AutodevDatabase db;

    /** 登记一条待处理的授权请求。同一会话内同一 {@code askId} 已存在时不覆盖，直接返回已有记录， 会话恢复后重放的请求因此不会重复登记，也不会冲掉已作出的决定。 */
    public DevPermission insertIfAbsent(
            long sessionId, String askId, String toolCallId, PermissionKind kind, String request) {
        return db.jdbc()
                .sql(
                        """
                        INSERT INTO dev_permission (session_id, ask_id, tool_call_id, kind, request)
                        VALUES (:sessionId, :askId, :toolCallId, :kind, CAST(:request AS jsonb))
                        ON CONFLICT (session_id, ask_id) DO UPDATE SET ask_id = EXCLUDED.ask_id
                        RETURNING"""
                                + " "
                                + COLUMNS)
                .param("sessionId", sessionId)
                .param("askId", askId)
                .param("toolCallId", toolCallId)
                .param("kind", kind.name())
                .param("request", request)
                .query(MAPPER)
                .single();
    }

    /**
     * 记录处理结果。只有仍待处理的请求才会被更新，规则和人同时回应时先到的生效。
     *
     * @return 更新后的记录；请求已被处理或不存在时为空
     */
    public Optional<DevPermission> decide(
            long id, PermissionDecision decision, String decidedBy, String optionId) {
        return db.jdbc()
                .sql(
                        """
                        UPDATE dev_permission SET
                            decision = :decision, decided_by = :decidedBy, option_id = :optionId,
                            decided_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                        WHERE id = :id AND decision = 'PENDING'
                        RETURNING"""
                                + " "
                                + COLUMNS)
                .param("id", id)
                .param("decision", decision.name())
                .param("decidedBy", decidedBy)
                .param("optionId", optionId)
                .query(MAPPER)
                .optional();
    }

    public Optional<DevPermission> findById(long id) {
        return db.jdbc()
                .sql("SELECT " + COLUMNS + " FROM dev_permission WHERE id = :id")
                .param("id", id)
                .query(MAPPER)
                .optional();
    }

    /** 会话内所有待处理的请求，按到达先后排序。 */
    public List<DevPermission> findPendingBySession(long sessionId) {
        return db.jdbc()
                .sql(
                        "SELECT "
                                + COLUMNS
                                + " FROM dev_permission WHERE session_id = :sessionId"
                                + " AND decision = 'PENDING' ORDER BY id")
                .param("sessionId", sessionId)
                .query(MAPPER)
                .list();
    }

    /** 项目内待处理的授权请求数，供座舱监控区显示。 */
    public int countPendingByProject(long projectId) {
        return db.jdbc()
                .sql(
                        """
                        SELECT COUNT(*)
                        FROM dev_permission p
                        JOIN dev_session s ON s.id = p.session_id
                        JOIN dev_task t ON t.id = s.task_id
                        WHERE t.project_id = :projectId AND p.decision = 'PENDING'""")
                .param("projectId", projectId)
                .query(Integer.class)
                .single();
    }

    private static DevPermission map(ResultSet rs, int rowNum) throws SQLException {
        return new DevPermission(
                rs.getLong("id"),
                rs.getLong("session_id"),
                rs.getString("ask_id"),
                rs.getString("tool_call_id"),
                Rows.enumValue(rs, "kind", PermissionKind.class),
                rs.getString("request"),
                Rows.enumValue(rs, "decision", PermissionDecision.class),
                rs.getString("decided_by"),
                rs.getString("option_id"),
                Rows.instant(rs, "decided_at"),
                Rows.instant(rs, "created_at"),
                Rows.instant(rs, "updated_at"));
    }
}
