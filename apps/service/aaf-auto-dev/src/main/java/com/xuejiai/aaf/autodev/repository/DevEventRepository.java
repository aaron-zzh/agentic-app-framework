package com.xuejiai.aaf.autodev.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import com.xuejiai.aaf.autodev.config.AutodevDatabase;
import com.xuejiai.aaf.autodev.model.DevEvent;
import com.xuejiai.aaf.autodev.model.EventKind;

import lombok.RequiredArgsConstructor;

/**
 * 任务事件的持久化。事件只追加，序号在任务内单调递增，SSE 按序号续传。
 *
 * <p>工具调用是例外：同一会话内按 {@code toolCallId} 更新同一行，序号保持不变。更新后序号不变，续传的客户端不会重新读到它， 所以调用方需要在状态变化时另写一条 {@link
 * EventKind#STATUS} 事件通知续传方。
 */
@Repository
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevEventRepository {

    private static final String COLUMNS =
            """
            id, task_id, session_id, seq, kind, tool_call_id,
            CAST(payload AS text) AS payload, created_at, updated_at""";

    private static final RowMapper<DevEvent> MAPPER = DevEventRepository::map;

    private static final String FIND_TOOL_CALL =
            "SELECT "
                    + COLUMNS
                    + " FROM dev_event WHERE session_id = :sessionId"
                    + " AND tool_call_id = :toolCallId AND kind = 'TOOL_CALL'";

    private final AutodevDatabase db;

    /**
     * 追加一条事件，序号由库分配。
     *
     * @param sessionId 所属会话；验证、合并事件没有会话，传 {@code null}
     * @param payload JSON 文本，为空时按空对象处理
     */
    public DevEvent append(
            long taskId, Long sessionId, EventKind kind, String toolCallId, String payload) {
        return db.inTransaction(
                () -> {
                    lockTask(taskId);
                    return db.jdbc()
                            .sql(
                                    """
                                    INSERT INTO dev_event (
                                        task_id, session_id, seq, kind, tool_call_id, payload)
                                    VALUES (
                                        :taskId, :sessionId,
                                        (SELECT COALESCE(MAX(seq), 0) + 1 FROM dev_event
                                         WHERE task_id = :taskId),
                                        :kind, :toolCallId, CAST(:payload AS jsonb))
                                    RETURNING"""
                                            + " "
                                            + COLUMNS)
                            .param("taskId", taskId)
                            .param("sessionId", sessionId)
                            .param("kind", kind.name())
                            .param("toolCallId", toolCallId)
                            .param("payload", jsonOrEmpty(payload))
                            .query(MAPPER)
                            .single();
                });
    }

    /**
     * 写入或更新一条工具调用事件：同一会话内同一 {@code toolCallId} 已存在则更新内容，序号不变。
     *
     * @return 写入后的记录，以及是否是新建的
     */
    public ToolCallWrite upsertToolCall(
            long taskId, long sessionId, String toolCallId, String payload) {
        return db.inTransaction(
                () -> {
                    lockTask(taskId);
                    var existing =
                            db.jdbc()
                                    .sql(FIND_TOOL_CALL)
                                    .param("sessionId", sessionId)
                                    .param("toolCallId", toolCallId)
                                    .query(MAPPER)
                                    .optional();
                    if (existing.isEmpty()) {
                        return new ToolCallWrite(
                                append(taskId, sessionId, EventKind.TOOL_CALL, toolCallId, payload),
                                true);
                    }
                    var updated =
                            db.jdbc()
                                    .sql(
                                            """
                                            UPDATE dev_event SET
                                                payload = CAST(:payload AS jsonb),
                                                updated_at = CURRENT_TIMESTAMP
                                            WHERE id = :id
                                            RETURNING"""
                                                    + " "
                                                    + COLUMNS)
                                    .param("id", existing.get().id())
                                    .param("payload", jsonOrEmpty(payload))
                                    .query(MAPPER)
                                    .single();
                    return new ToolCallWrite(updated, false);
                });
    }

    /** 按序号读取序号大于 {@code afterSeq} 的事件，最多 {@code limit} 条。 */
    public List<DevEvent> findAfter(long taskId, long afterSeq, int limit) {
        return db.jdbc()
                .sql(
                        "SELECT "
                                + COLUMNS
                                + " FROM dev_event WHERE task_id = :taskId AND seq > :afterSeq"
                                + " ORDER BY seq LIMIT :limit")
                .param("taskId", taskId)
                .param("afterSeq", afterSeq)
                .param("limit", limit)
                .query(MAPPER)
                .list();
    }

    /** 任务当前最大序号，没有事件时为 0。 */
    public long latestSeq(long taskId) {
        return db.jdbc()
                .sql("SELECT COALESCE(MAX(seq), 0) FROM dev_event WHERE task_id = :taskId")
                .param("taskId", taskId)
                .query(Long.class)
                .single();
    }

    /** 工具调用写入的结果。 */
    public record ToolCallWrite(DevEvent event, boolean created) {}

    /** 用咨询锁把同一任务的事件写入串行化，不占用任务行，避免与任务状态更新互相等待。事务结束自动释放。 */
    private void lockTask(long taskId) {
        db.jdbc()
                .sql("SELECT pg_advisory_xact_lock(:taskId)")
                .param("taskId", taskId)
                .query()
                .singleRow();
    }

    private static String jsonOrEmpty(String json) {
        return json == null || json.isBlank() ? "{}" : json;
    }

    private static DevEvent map(ResultSet rs, int rowNum) throws SQLException {
        return new DevEvent(
                rs.getLong("id"),
                rs.getLong("task_id"),
                Rows.nullableLong(rs, "session_id"),
                rs.getLong("seq"),
                Rows.enumValue(rs, "kind", EventKind.class),
                rs.getString("tool_call_id"),
                rs.getString("payload"),
                Rows.instant(rs, "created_at"),
                Rows.instant(rs, "updated_at"));
    }
}
