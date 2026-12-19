package com.xuejiai.aaf.autodev.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import com.xuejiai.aaf.autodev.config.AutodevDatabase;
import com.xuejiai.aaf.autodev.model.DevSession;
import com.xuejiai.aaf.autodev.model.SessionStatus;

import lombok.RequiredArgsConstructor;

/** kiro-cli 会话的持久化。状态变更带乐观锁，高频的上下文占用更新不占用版本号。 */
@Repository
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevSessionRepository {

    private static final String COLUMNS =
            """
            id, task_id, acp_session_id, mode_id, model_id, status, stop_reason, started_at,
            ended_at, context_usage, created_at, updated_at, version""";

    private static final RowMapper<DevSession> MAPPER = DevSessionRepository::map;

    private final AutodevDatabase db;

    /** 新建会话，状态固定为进行中，开始时间由库生成。 */
    public DevSession insert(long taskId, String acpSessionId, String modeId, String modelId) {
        return db.jdbc()
                .sql(
                        """
                        INSERT INTO dev_session (task_id, acp_session_id, mode_id, model_id)
                        VALUES (:taskId, :acpSessionId, :modeId, :modelId)
                        RETURNING"""
                                + " "
                                + COLUMNS)
                .param("taskId", taskId)
                .param("acpSessionId", acpSessionId)
                .param("modeId", modeId)
                .param("modelId", modelId)
                .query(MAPPER)
                .single();
    }

    public Optional<DevSession> findById(long id) {
        return db.jdbc()
                .sql("SELECT " + COLUMNS + " FROM dev_session WHERE id = :id")
                .param("id", id)
                .query(MAPPER)
                .optional();
    }

    public Optional<DevSession> findByAcpSessionId(String acpSessionId) {
        return db.jdbc()
                .sql("SELECT " + COLUMNS + " FROM dev_session WHERE acp_session_id = :acpId")
                .param("acpId", acpSessionId)
                .query(MAPPER)
                .optional();
    }

    /** 任务的所有会话，按创建先后排序。 */
    public List<DevSession> findByTask(long taskId) {
        return db.jdbc()
                .sql("SELECT " + COLUMNS + " FROM dev_session WHERE task_id = :taskId ORDER BY id")
                .param("taskId", taskId)
                .query(MAPPER)
                .list();
    }

    /** 变更会话状态。进入终态（已结束、失败、已中断）时同时写入结束时间。 */
    public DevSession updateStatus(long id, int version, SessionStatus status, String stopReason) {
        return db.jdbc()
                .sql(
                        """
                        UPDATE dev_session SET
                            status = :status, stop_reason = :stopReason,
                            ended_at = CASE WHEN CAST(:status AS varchar) = 'ACTIVE' THEN NULL
                                            ELSE COALESCE(ended_at, CURRENT_TIMESTAMP) END,
                            updated_at = CURRENT_TIMESTAMP, version = version + 1
                        WHERE id = :id AND version = :version
                        RETURNING"""
                                + " "
                                + COLUMNS)
                .param("id", id)
                .param("version", version)
                .param("status", status.name())
                .param("stopReason", stopReason)
                .query(MAPPER)
                .optional()
                .orElseThrow(() -> new OptimisticLockingFailureException("会话已被修改或不存在：id=" + id));
    }

    /** 记录当前角色与模型。 */
    public void updateConfig(long id, String modeId, String modelId) {
        db.jdbc()
                .sql(
                        """
                        UPDATE dev_session SET
                            mode_id = :modeId, model_id = :modelId, updated_at = CURRENT_TIMESTAMP
                        WHERE id = :id""")
                .param("id", id)
                .param("modeId", modeId)
                .param("modelId", modelId)
                .update();
    }

    /** 记录最近一次的上下文占用百分比。更新频繁，不检查也不增加版本号。 */
    public void updateContextUsage(long id, double usage) {
        db.jdbc()
                .sql(
                        """
                        UPDATE dev_session SET context_usage = :usage, updated_at = CURRENT_TIMESTAMP
                        WHERE id = :id""")
                .param("id", id)
                .param("usage", usage)
                .update();
    }

    /** 启动时调用：把仍为进行中的会话置为已中断，它们的进程已随服务退出。返回受影响的会话数。 */
    public int interruptActive() {
        return db.jdbc()
                .sql(
                        """
                        UPDATE dev_session SET
                            status = 'INTERRUPTED', ended_at = COALESCE(ended_at, CURRENT_TIMESTAMP),
                            updated_at = CURRENT_TIMESTAMP, version = version + 1
                        WHERE status = 'ACTIVE'""")
                .update();
    }

    private static DevSession map(ResultSet rs, int rowNum) throws SQLException {
        return new DevSession(
                rs.getLong("id"),
                rs.getLong("task_id"),
                rs.getString("acp_session_id"),
                rs.getString("mode_id"),
                rs.getString("model_id"),
                Rows.enumValue(rs, "status", SessionStatus.class),
                rs.getString("stop_reason"),
                Rows.instant(rs, "started_at"),
                Rows.instant(rs, "ended_at"),
                Rows.nullableDouble(rs, "context_usage"),
                Rows.instant(rs, "created_at"),
                Rows.instant(rs, "updated_at"),
                rs.getInt("version"));
    }
}
