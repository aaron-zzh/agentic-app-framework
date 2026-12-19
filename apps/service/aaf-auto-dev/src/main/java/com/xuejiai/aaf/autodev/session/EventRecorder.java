package com.xuejiai.aaf.autodev.session;

import java.util.HashMap;
import java.util.Map;

import org.springframework.context.ApplicationEventPublisher;

import com.xuejiai.aaf.autodev.acp.client.AcpPermissionRequest;
import com.xuejiai.aaf.autodev.acp.client.AcpUpdate;
import com.xuejiai.aaf.autodev.model.DevEvent;
import com.xuejiai.aaf.autodev.model.EventKind;
import com.xuejiai.aaf.autodev.model.PermissionDecision;
import com.xuejiai.aaf.autodev.repository.DevEventRepository;
import com.xuejiai.aaf.autodev.repository.DevSessionRepository;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * 把一个会话的 ACP 更新映射成任务事件并落库。
 *
 * <p>只在该会话的串行线程上使用，内部状态不加锁。消息与推理文本按片段聚合，遇到工具调用或本轮结束时写成一行；工具调用按 {@code toolCallId} 更新同一行。
 * 未识别的更新类型一律忽略，不让会话失败。
 */
final class EventRecorder {

    private static final JsonMapper MAPPER = JsonMapper.shared();

    /** 工具输出写入事件前的长度上限，超出截断。 */
    private static final int MAX_OUTPUT_CHARS = 20_000;

    private static final String CONFIG_MODEL = "model";

    private final long taskId;
    private final long sessionId;
    private final DevEventRepository events;
    private final DevSessionRepository sessions;
    private final ApplicationEventPublisher publisher;

    private final StringBuilder message = new StringBuilder();
    private final StringBuilder thought = new StringBuilder();
    private final Map<String, ObjectNode> toolCalls = new HashMap<>();
    private String modeId;
    private String modelId;
    private JsonNode turnMetering;

    EventRecorder(
            long taskId,
            long sessionId,
            String modeId,
            String modelId,
            DevEventRepository events,
            DevSessionRepository sessions,
            ApplicationEventPublisher publisher) {
        this.taskId = taskId;
        this.sessionId = sessionId;
        this.modeId = modeId;
        this.modelId = modelId;
        this.events = events;
        this.sessions = sessions;
        this.publisher = publisher;
    }

    void onUpdate(AcpUpdate update) {
        switch (update) {
            case AcpUpdate.AgentMessageChunk chunk -> {
                flush(thought, EventKind.AGENT_THOUGHT);
                message.append(chunk.text());
            }
            case AcpUpdate.AgentThoughtChunk chunk -> {
                flush(message, EventKind.AGENT_MESSAGE);
                thought.append(chunk.text());
            }
            case AcpUpdate.ToolCall call -> onToolCall(call);
            case AcpUpdate.ToolCallUpdate call -> onToolCallUpdate(call);
            case AcpUpdate.ModeChanged changed -> {
                modeId = changed.modeId();
                sessions.updateConfig(sessionId, modeId, modelId);
            }
            case AcpUpdate.ConfigChanged changed -> onConfigChanged(changed.configOptions());
            case AcpUpdate.SessionInfo info -> onSessionInfo(info);
            // 用户消息的回显只在重放时出现，重放不落库；其余未知类型忽略
            case AcpUpdate.UserMessageChunk ignored -> {}
            case AcpUpdate.Unknown ignored -> {}
        }
    }

    /** 把已聚合的消息与推理文本写成事件。 */
    void flushText() {
        flush(thought, EventKind.AGENT_THOUGHT);
        flush(message, EventKind.AGENT_MESSAGE);
    }

    void recordUserMessage(String text) {
        var payload = MAPPER.createObjectNode();
        payload.put("text", text);
        append(EventKind.USER_MESSAGE, null, payload);
    }

    /**
     * 记录一条授权事件。请求到达时记一次（可能还是待处理），人作出决定后再记一次，以便续传方感知。
     *
     * <p>内容带上 {@code permissionId} 和 agent 提供的选项，界面据此渲染选择并回应授权接口。
     *
     * @param reason 规则判定的原因；人决定时为空
     */
    void recordPermission(
            long permissionId,
            AcpPermissionRequest request,
            PermissionDecision decision,
            String decidedBy,
            String reason) {
        flushText();
        var payload = MAPPER.createObjectNode();
        payload.put("permissionId", permissionId);
        payload.put("askId", request.askId());
        payload.put("kind", request.kind().name());
        payload.put("title", request.title());
        payload.put("resource", request.resource());
        payload.put("decision", decision.name());
        payload.put("decidedBy", decidedBy);
        payload.put("reason", reason);
        if (!request.files().isEmpty()) {
            payload.set("files", MAPPER.valueToTree(request.files()));
        }
        var options = payload.putArray("options");
        for (var option : request.options()) {
            var item = options.addObject();
            item.put("optionId", option.optionId());
            item.put("name", option.name());
            item.put("kind", option.kind());
        }
        append(EventKind.PERMISSION, request.toolCallId(), payload);
    }

    /** 以 {@code session/prompt} 的响应为准记录一轮结束，附带最近收到的计量信息。 */
    void recordTurnEnd(String stopReason) {
        flushText();
        var payload = MAPPER.createObjectNode();
        payload.put("stopReason", stopReason);
        if (turnMetering != null) {
            payload.set("metering", turnMetering);
            turnMetering = null;
        }
        append(EventKind.TURN_END, null, payload);
    }

    private void onToolCall(AcpUpdate.ToolCall call) {
        flushText();
        var node = MAPPER.createObjectNode();
        node.put("toolCallId", call.toolCallId());
        node.put("title", call.title());
        node.put("kind", call.kind());
        node.put("status", call.status());
        if (call.rawInput() != null) {
            putLimited(node, "input", call.rawInput());
        }
        toolCalls.put(call.toolCallId(), node);
        writeToolCall(node, false);
    }

    private void onToolCallUpdate(AcpUpdate.ToolCallUpdate call) {
        var node =
                toolCalls.computeIfAbsent(
                        call.toolCallId(), id -> MAPPER.createObjectNode().put("toolCallId", id));
        if (call.status() != null) {
            node.put("status", call.status());
        }
        if (call.rawOutput() != null) {
            putLimited(node, "output", call.rawOutput());
        }
        writeToolCall(node, call.status() != null);
    }

    private void writeToolCall(ObjectNode node, boolean statusChanged) {
        var toolCallId = node.path("toolCallId").asString();
        var result = events.upsertToolCall(taskId, sessionId, toolCallId, node.toString());
        if (result.created()) {
            publish(result.event());
            return;
        }
        // 更新行时序号不变，续传的客户端读不到，另写一条状态事件通知它
        if (statusChanged) {
            var payload = MAPPER.createObjectNode();
            payload.put("toolCallId", toolCallId);
            payload.put("status", node.path("status").asString());
            append(EventKind.STATUS, toolCallId, payload);
        }
    }

    private void onConfigChanged(JsonNode configOptions) {
        if (configOptions == null) {
            return;
        }
        for (var option : configOptions) {
            if (CONFIG_MODEL.equals(option.path("id").asString(null))) {
                modelId = option.path("currentValue").asString(null);
                sessions.updateConfig(sessionId, modeId, modelId);
                return;
            }
        }
    }

    private void onSessionInfo(AcpUpdate.SessionInfo info) {
        if ("context_usage".equals(info.kind()) && info.usagePercentage() != null) {
            sessions.updateContextUsage(sessionId, info.usagePercentage());
        } else if ("turn_completion".equals(info.kind())) {
            // 只暂存计量。一轮是否结束以 prompt 的响应为准，不以这条更新为准
            turnMetering = info.kiroMeta();
        }
    }

    private void flush(StringBuilder buffer, EventKind kind) {
        if (buffer.isEmpty()) {
            return;
        }
        var payload = MAPPER.createObjectNode();
        payload.put("text", buffer.toString());
        buffer.setLength(0);
        append(kind, null, payload);
    }

    private void append(EventKind kind, String toolCallId, ObjectNode payload) {
        publish(events.append(taskId, sessionId, kind, toolCallId, payload.toString()));
    }

    private void publish(DevEvent event) {
        publisher.publishEvent(new TaskEventPublished(taskId, event.seq(), event.kind()));
    }

    /** 把可能很大的内容放进字段，超过上限时改存截断后的文本。 */
    private static void putLimited(ObjectNode node, String field, JsonNode value) {
        var text = value.toString();
        if (text.length() <= MAX_OUTPUT_CHARS) {
            node.set(field, value);
        } else {
            node.put(field, text.substring(0, MAX_OUTPUT_CHARS) + "…");
        }
    }
}
