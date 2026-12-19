package com.xuejiai.aaf.autodev.model;

import java.time.Instant;

/**
 * 一次 kiro-cli 运行，属于且只属于一个任务。
 *
 * @param acpSessionId kiro-cli 的会话 ID，恢复时使用
 * @param modeId 当前角色
 * @param modelId 当前模型
 * @param stopReason 最近一轮的结束原因
 * @param contextUsage 最近一次的上下文占用百分比
 */
public record DevSession(
        Long id,
        Long taskId,
        String acpSessionId,
        String modeId,
        String modelId,
        SessionStatus status,
        String stopReason,
        Instant startedAt,
        Instant endedAt,
        Double contextUsage,
        Instant createdAt,
        Instant updatedAt,
        int version) {}
