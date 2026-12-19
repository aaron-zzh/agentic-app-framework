package com.xuejiai.aaf.autodev.model;

import java.time.Instant;

/**
 * kiro-cli 发来的一次授权请求及其处理结果。
 *
 * @param askId 请求唯一键，来自 {@code _meta.kiro.askId}；{@code toolCallId} 会重复，不能做主键
 * @param toolCallId 关联的工具调用
 * @param request agent 发来的完整请求，JSON 文本
 * @param decidedBy {@code RULE} 或用户 ID
 * @param optionId 实际回应的选项
 */
public record DevPermission(
        Long id,
        Long sessionId,
        String askId,
        String toolCallId,
        PermissionKind kind,
        String request,
        PermissionDecision decision,
        String decidedBy,
        String optionId,
        Instant decidedAt,
        Instant createdAt,
        Instant updatedAt) {}
