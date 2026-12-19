package com.xuejiai.aaf.autodev.model;

import java.time.Instant;
import java.util.List;

/**
 * 开发任务：一个可独立验证的小改动。
 *
 * @param seq 项目内序号
 * @param acceptance 完成标准
 * @param writeScope 写入范围路径模式；除 PLAN 外必须非空
 * @param statusReason 失败、中断、取消的原因
 * @param originRef 来源引用，如助理线程 ID
 * @param refs 关联的文档路径
 * @param baseCommit 任务分支的基线提交
 */
public record DevTask(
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
        Instant createdAt,
        Instant updatedAt,
        int version) {}
