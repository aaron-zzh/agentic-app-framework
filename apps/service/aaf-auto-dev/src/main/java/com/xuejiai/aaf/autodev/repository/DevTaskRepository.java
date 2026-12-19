package com.xuejiai.aaf.autodev.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import com.xuejiai.aaf.autodev.config.AutodevDatabase;
import com.xuejiai.aaf.autodev.model.DevTask;
import com.xuejiai.aaf.autodev.model.TaskKind;
import com.xuejiai.aaf.autodev.model.TaskOrigin;
import com.xuejiai.aaf.autodev.model.TaskStatus;

import lombok.RequiredArgsConstructor;

/** 开发任务的持久化。更新都带乐观锁：版本号与库里不一致时抛 {@link OptimisticLockingFailureException}。 */
@Repository
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevTaskRepository {

    private static final String COLUMNS =
            """
            id, project_id, seq, title, description, acceptance, kind, write_scope, status,
            status_reason, origin_type, origin_ref, refs, base_commit, branch, worktree_path,
            result_summary, created_at, updated_at, version""";

    private static final RowMapper<DevTask> MAPPER = DevTaskRepository::map;

    private final AutodevDatabase db;

    /**
     * 新建任务。项目内序号由库分配（当前最大值加一），传入的 {@code id}、{@code seq}、状态、时间和版本被忽略， 状态固定为草稿。同一项目的并发创建通过锁住项目行串行化。
     */
    public DevTask insert(DevTask task) {
        return db.inTransaction(
                () -> {
                    db.jdbc()
                            .sql("SELECT id FROM dev_project WHERE id = :projectId FOR UPDATE")
                            .param("projectId", task.projectId())
                            .query(Long.class)
                            .optional()
                            .orElseThrow(
                                    () ->
                                            new IllegalArgumentException(
                                                    "项目不存在：id=" + task.projectId()));
                    return db.jdbc()
                            .sql(
                                    """
                                    INSERT INTO dev_task (
                                        project_id, seq, title, description, acceptance, kind,
                                        write_scope, origin_type, origin_ref, refs)
                                    VALUES (
                                        :projectId,
                                        (SELECT COALESCE(MAX(seq), 0) + 1 FROM dev_task
                                         WHERE project_id = :projectId),
                                        :title, :description, :acceptance, :kind,
                                        :writeScope, :originType, :originRef, :refs)
                                    RETURNING"""
                                            + " "
                                            + COLUMNS)
                            .param("projectId", task.projectId())
                            .param("title", task.title())
                            .param("description", nullToEmpty(task.description()))
                            .param("acceptance", nullToEmpty(task.acceptance()))
                            .param("kind", task.kind().name())
                            .param("writeScope", Rows.toArray(task.writeScope()))
                            .param("originType", task.originType().name())
                            .param("originRef", task.originRef())
                            .param("refs", Rows.toArray(task.refs()))
                            .query(MAPPER)
                            .single();
                });
    }

    public Optional<DevTask> findById(long id) {
        return db.jdbc()
                .sql("SELECT " + COLUMNS + " FROM dev_task WHERE id = :id")
                .param("id", id)
                .query(MAPPER)
                .optional();
    }

    /** 项目内所有任务，按序号排序。 */
    public List<DevTask> findByProject(long projectId) {
        return db.jdbc()
                .sql(
                        "SELECT "
                                + COLUMNS
                                + " FROM dev_task WHERE project_id = :projectId ORDER BY seq")
                .param("projectId", projectId)
                .query(MAPPER)
                .list();
    }

    /** 项目内指定状态的任务，按序号排序。调度器用它取就绪任务和占用名额的任务。 */
    public List<DevTask> findByProjectAndStatuses(long projectId, Collection<TaskStatus> statuses) {
        if (statuses.isEmpty()) {
            return List.of();
        }
        return db.jdbc()
                .sql(
                        "SELECT "
                                + COLUMNS
                                + " FROM dev_task WHERE project_id = :projectId"
                                + " AND status IN (:statuses) ORDER BY seq")
                .param("projectId", projectId)
                .param("statuses", Rows.names(statuses))
                .query(MAPPER)
                .list();
    }

    /** 更新草稿阶段可编辑的内容：标题、说明、完成标准、类型、写入范围、关联文档。状态、工作目录等由专门的方法修改。 */
    public DevTask updateContent(DevTask task) {
        return requireUpdated(
                db.jdbc()
                        .sql(
                                """
                                UPDATE dev_task SET
                                    title = :title, description = :description,
                                    acceptance = :acceptance, kind = :kind,
                                    write_scope = :writeScope, refs = :refs,
                                    updated_at = CURRENT_TIMESTAMP, version = version + 1
                                WHERE id = :id AND version = :version
                                RETURNING"""
                                        + " "
                                        + COLUMNS)
                        .param("id", task.id())
                        .param("version", task.version())
                        .param("title", task.title())
                        .param("description", nullToEmpty(task.description()))
                        .param("acceptance", nullToEmpty(task.acceptance()))
                        .param("kind", task.kind().name())
                        .param("writeScope", Rows.toArray(task.writeScope()))
                        .param("refs", Rows.toArray(task.refs()))
                        .query(MAPPER)
                        .optional(),
                task.id());
    }

    /** 变更状态。{@code reason} 记录失败、中断、取消的原因，其他状态可为空。 */
    public DevTask updateStatus(long id, int version, TaskStatus status, String reason) {
        return requireUpdated(
                db.jdbc()
                        .sql(
                                """
                                UPDATE dev_task SET
                                    status = :status, status_reason = :reason,
                                    updated_at = CURRENT_TIMESTAMP, version = version + 1
                                WHERE id = :id AND version = :version
                                RETURNING"""
                                        + " "
                                        + COLUMNS)
                        .param("id", id)
                        .param("version", version)
                        .param("status", status.name())
                        .param("reason", reason)
                        .query(MAPPER)
                        .optional(),
                id);
    }

    /** 记录任务的分支、基线提交和工作目录，在创建 worktree 之后调用。 */
    public DevTask updateWorkspace(
            long id, int version, String baseCommit, String branch, String worktreePath) {
        return requireUpdated(
                db.jdbc()
                        .sql(
                                """
                                UPDATE dev_task SET
                                    base_commit = :baseCommit, branch = :branch,
                                    worktree_path = :worktreePath,
                                    updated_at = CURRENT_TIMESTAMP, version = version + 1
                                WHERE id = :id AND version = :version
                                RETURNING"""
                                        + " "
                                        + COLUMNS)
                        .param("id", id)
                        .param("version", version)
                        .param("baseCommit", baseCommit)
                        .param("branch", branch)
                        .param("worktreePath", worktreePath)
                        .query(MAPPER)
                        .optional(),
                id);
    }

    /** 记录任务结果摘要。 */
    public DevTask updateResultSummary(long id, int version, String summary) {
        return requireUpdated(
                db.jdbc()
                        .sql(
                                """
                                UPDATE dev_task SET
                                    result_summary = :summary,
                                    updated_at = CURRENT_TIMESTAMP, version = version + 1
                                WHERE id = :id AND version = :version
                                RETURNING"""
                                        + " "
                                        + COLUMNS)
                        .param("id", id)
                        .param("version", version)
                        .param("summary", summary)
                        .query(MAPPER)
                        .optional(),
                id);
    }

    /** 启动时调用：把仍处于运行中、等待输入、验证中的任务置为已中断，它们的会话已随进程丢失。返回受影响的任务数。 */
    public int interruptInFlight(String reason) {
        return db.jdbc()
                .sql(
                        """
                        UPDATE dev_task SET
                            status = 'INTERRUPTED', status_reason = :reason,
                            updated_at = CURRENT_TIMESTAMP, version = version + 1
                        WHERE status IN ('RUNNING', 'WAITING_INPUT', 'VERIFYING')""")
                .param("reason", reason)
                .update();
    }

    /** 删除任务，其依赖、会话、事件随之级联删除。 */
    public boolean deleteById(long id) {
        return db.jdbc().sql("DELETE FROM dev_task WHERE id = :id").param("id", id).update() > 0;
    }

    private static DevTask requireUpdated(Optional<DevTask> updated, long id) {
        return updated.orElseThrow(
                () -> new OptimisticLockingFailureException("任务已被修改或不存在：id=" + id));
    }

    private static String nullToEmpty(String value) {
        return value == null ? "" : value;
    }

    private static DevTask map(ResultSet rs, int rowNum) throws SQLException {
        return new DevTask(
                rs.getLong("id"),
                rs.getLong("project_id"),
                rs.getInt("seq"),
                rs.getString("title"),
                rs.getString("description"),
                rs.getString("acceptance"),
                Rows.enumValue(rs, "kind", TaskKind.class),
                Rows.textList(rs, "write_scope"),
                Rows.enumValue(rs, "status", TaskStatus.class),
                rs.getString("status_reason"),
                Rows.enumValue(rs, "origin_type", TaskOrigin.class),
                rs.getString("origin_ref"),
                Rows.textList(rs, "refs"),
                rs.getString("base_commit"),
                rs.getString("branch"),
                rs.getString("worktree_path"),
                rs.getString("result_summary"),
                Rows.instant(rs, "created_at"),
                Rows.instant(rs, "updated_at"),
                rs.getInt("version"));
    }
}
