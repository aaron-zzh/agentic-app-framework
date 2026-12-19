package com.xuejiai.aaf.autodev.acp.client;

import tools.jackson.databind.JsonNode;

/**
 * {@code session/update} 的带类型表示。只解析上层关心的类型，其余归入 {@link SessionInfo} 或 {@link Unknown}，
 * 未知的类型和字段一律保留原始内容、不报错。
 */
public sealed interface AcpUpdate {

    /** 助理回复的文本片段。 */
    record AgentMessageChunk(String text) implements AcpUpdate {}

    /** 推理过程的文本片段。 */
    record AgentThoughtChunk(String text) implements AcpUpdate {}

    /** 用户消息的回显，会话恢复重放历史时出现。 */
    record UserMessageChunk(String text) implements AcpUpdate {}

    /**
     * 工具调用开始。
     *
     * @param kind 工具种类，如 {@code edit}、{@code execute}、{@code read}
     * @param status 状态，如 {@code in_progress}
     * @param rawInput 工具入参
     */
    record ToolCall(String toolCallId, String title, String kind, String status, JsonNode rawInput)
            implements AcpUpdate {}

    /**
     * 工具调用的进度。只带发生变化的字段，没变的字段为 {@code null}。
     *
     * @param status 新状态，如 {@code completed}、{@code failed}
     * @param rawOutput 工具输出
     */
    record ToolCallUpdate(String toolCallId, String status, JsonNode rawOutput)
            implements AcpUpdate {}

    /** 当前角色变化。 */
    record ModeChanged(String modeId) implements AcpUpdate {}

    /** 配置项变化，如模型、推理强度。 */
    record ConfigChanged(JsonNode configOptions) implements AcpUpdate {}

    /**
     * 会话信息。{@code kind} 取自 {@code _meta.kiro.kind}，如 {@code context_usage}、{@code turn_end}。
     *
     * @param kind 信息种类；缺失时为 {@code null}
     * @param usagePercentage 上下文占用百分比，只在 {@code context_usage} 时有值
     * @param stopReason 本轮结束原因，只在 {@code turn_end} 时有值
     * @param kiroMeta 完整的 {@code _meta.kiro}，供上层读取其他字段
     */
    record SessionInfo(String kind, Double usagePercentage, String stopReason, JsonNode kiroMeta)
            implements AcpUpdate {}

    /** 未识别的更新类型。 */
    record Unknown(String type, JsonNode raw) implements AcpUpdate {}
}
