package com.xuejiai.aaf.autodev.task.vo;

import java.time.Instant;
import java.util.List;

import com.xuejiai.aaf.autodev.model.DevTask;
import com.xuejiai.aaf.autodev.model.TaskKind;
import com.xuejiai.aaf.autodev.model.TaskOrigin;
import com.xuejiai.aaf.autodev.model.TaskStatus;

/**
 * 开发任务。
 *
 * @param dependsOn 依赖的任务 ID，这些任务都合并后本任务才会启动
 */
public record TaskVO(
        Long id,
        Long projectId,
        int seq,
        String title,
        String description,
        String acceptance,
        TaskKind kind,
        List<String> writeScope,
        TaskStatus status,
        String statusReason,
        TaskOrigin originType,
        String originRef,
        List<String> refs,
        String baseCommit,
        String branch,
        String worktreePath,
        String resultSummary,
        List<Long> dependsOn,
        Instant createdAt,
        Instant updatedAt,
        int version) {

    public static TaskVO from(DevTask task, List<Long> dependsOn) {
        return new TaskVO(
                task.id(),
                task.projectId(),
                task.seq(),
                task.title(),
                task.description(),
                task.acceptance(),
                task.kind(),
                task.writeScope(),
                task.status(),
                task.statusReason(),
                task.originType(),
                task.originRef(),
                task.refs(),
                task.baseCommit(),
                task.branch(),
                task.worktreePath(),
                task.resultSummary(),
                dependsOn,
                task.createdAt(),
                task.updatedAt(),
                task.version());
    }
}
