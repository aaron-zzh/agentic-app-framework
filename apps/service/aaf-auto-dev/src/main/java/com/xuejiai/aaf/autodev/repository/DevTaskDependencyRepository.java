package com.xuejiai.aaf.autodev.repository;

import java.util.List;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.stereotype.Repository;

import com.xuejiai.aaf.autodev.config.AutodevDatabase;
import com.xuejiai.aaf.autodev.model.DevTaskDependency;

import lombok.RequiredArgsConstructor;

/**
 * 任务依赖的持久化。
 *
 * <p>只做存取。同一项目内、无环这两条约束由写入方在调用前校验，库里只防自依赖和重复。
 */
@Repository
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevTaskDependencyRepository {

    private final AutodevDatabase db;

    /** 添加依赖：{@code taskId} 要等 {@code dependsOnId} 合并后才能启动。已存在时不重复添加。 */
    public void add(long taskId, long dependsOnId) {
        db.jdbc()
                .sql(
                        """
                        INSERT INTO dev_task_dependency (task_id, depends_on_id)
                        VALUES (:taskId, :dependsOnId)
                        ON CONFLICT DO NOTHING""")
                .param("taskId", taskId)
                .param("dependsOnId", dependsOnId)
                .update();
    }

    public boolean remove(long taskId, long dependsOnId) {
        return db.jdbc()
                        .sql(
                                """
                                DELETE FROM dev_task_dependency
                                WHERE task_id = :taskId AND depends_on_id = :dependsOnId""")
                        .param("taskId", taskId)
                        .param("dependsOnId", dependsOnId)
                        .update()
                > 0;
    }

    /** 任务依赖的所有任务 ID。 */
    public List<Long> findDependencyIds(long taskId) {
        return db.jdbc()
                .sql("SELECT depends_on_id FROM dev_task_dependency WHERE task_id = :taskId")
                .param("taskId", taskId)
                .query(Long.class)
                .list();
    }

    /** 依赖该任务的所有任务 ID。 */
    public List<Long> findDependentIds(long dependsOnId) {
        return db.jdbc()
                .sql("SELECT task_id FROM dev_task_dependency WHERE depends_on_id = :dependsOnId")
                .param("dependsOnId", dependsOnId)
                .query(Long.class)
                .list();
    }

    /** 项目内所有依赖关系，供调度器一次取齐。 */
    public List<DevTaskDependency> findByProject(long projectId) {
        return db.jdbc()
                .sql(
                        """
                        SELECT d.task_id, d.depends_on_id
                        FROM dev_task_dependency d
                        JOIN dev_task t ON t.id = d.task_id
                        WHERE t.project_id = :projectId""")
                .param("projectId", projectId)
                .query(
                        (rs, rowNum) ->
                                new DevTaskDependency(
                                        rs.getLong("task_id"), rs.getLong("depends_on_id")))
                .list();
    }
}
