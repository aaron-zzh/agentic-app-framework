package com.xuejiai.aaf.autodev.task.vo;

import java.time.Instant;

import com.xuejiai.aaf.autodev.model.DevEvent;
import com.xuejiai.aaf.autodev.model.EventKind;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 任务事件。工具调用行更新时 {@code seq} 不变，{@code updatedAt} 会变，客户端按 {@code toolCallId} 合并。
 *
 * @param seq 任务内序号，SSE 续传依据
 * @param sessionId 所属会话；验证、合并事件没有
 * @param payload 按类型存放的内容
 */
public record EventVO(
        long seq,
        EventKind kind,
        Long sessionId,
        String toolCallId,
        JsonNode payload,
        Instant createdAt,
        Instant updatedAt) {

    private static final JsonMapper MAPPER = JsonMapper.shared();

    public static EventVO from(DevEvent event) {
        return new EventVO(
                event.seq(),
                event.kind(),
                event.sessionId(),
                event.toolCallId(),
                MAPPER.readTree(event.payload()),
                event.createdAt(),
                event.updatedAt());
    }
}
