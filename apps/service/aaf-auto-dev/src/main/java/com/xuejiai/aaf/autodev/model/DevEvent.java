package com.xuejiai.aaf.autodev.model;

import java.time.Instant;

/**
 * 任务过程中的一条记录。
 *
 * @param sessionId 所属会话；验证、合并事件没有会话，为空
 * @param seq 任务内单调递增序号，SSE 续传依据；工具调用行更新时保持不变
 * @param toolCallId 工具调用与授权请求的关联键
 * @param payload 按类型存放的内容，JSON 文本
 */
public record DevEvent(
        Long id,
        Long taskId,
        Long sessionId,
        long seq,
        EventKind kind,
        String toolCallId,
        String payload,
        Instant createdAt,
        Instant updatedAt) {}
