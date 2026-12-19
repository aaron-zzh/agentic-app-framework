package com.xuejiai.aaf.autodev.acp.client;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import com.xuejiai.aaf.autodev.model.PermissionKind;

import tools.jackson.databind.JsonNode;

/**
 * 把 ACP 原始 JSON 解析成带类型的对象。
 *
 * <p>字段形态来自对 kiro-cli 3.10.2 的实测，见预研结论。对未知的类型和字段保持宽容：能识别的解析，不能识别的保留原始内容。
 */
final class AcpMessages {

    private AcpMessages() {}

    /** {@code _meta.kiro.replay} 为真，表示这是恢复会话时重放的历史。 */
    static boolean isReplay(JsonNode update) {
        return update.path("_meta").path("kiro").path("replay").asBoolean(false);
    }

    /** 解析 {@code session/update} 的 {@code update} 部分。 */
    static AcpUpdate parseUpdate(JsonNode update) {
        var type = text(update, "sessionUpdate");
        if (type == null) {
            return new AcpUpdate.Unknown(null, update);
        }
        return switch (type) {
            case "agent_message_chunk" -> new AcpUpdate.AgentMessageChunk(contentText(update));
            case "agent_thought_chunk" -> new AcpUpdate.AgentThoughtChunk(contentText(update));
            case "user_message_chunk" -> new AcpUpdate.UserMessageChunk(contentText(update));
            case "tool_call" ->
                    new AcpUpdate.ToolCall(
                            text(update, "toolCallId"),
                            text(update, "title"),
                            text(update, "kind"),
                            text(update, "status"),
                            update.get("rawInput"));
            case "tool_call_update" ->
                    new AcpUpdate.ToolCallUpdate(
                            text(update, "toolCallId"),
                            text(update, "status"),
                            update.get("rawOutput"));
            case "current_mode_update" -> new AcpUpdate.ModeChanged(text(update, "currentModeId"));
            case "config_option_update" -> new AcpUpdate.ConfigChanged(update.get("configOptions"));
            case "session_info_update" -> parseSessionInfo(update);
            default -> new AcpUpdate.Unknown(type, update);
        };
    }

    private static AcpUpdate parseSessionInfo(JsonNode update) {
        var kiro = update.path("_meta").path("kiro");
        var kind = text(kiro, "kind");
        Double usage = null;
        String stopReason = null;
        if ("context_usage".equals(kind)) {
            var node = kiro.path("usagePercentage");
            usage = node.isNumber() ? node.asDouble() : null;
        } else if ("turn_end".equals(kind)) {
            stopReason = text(kiro, "stopReason");
        }
        return new AcpUpdate.SessionInfo(kind, usage, stopReason, kiro);
    }

    /**
     * 解析 {@code session/request_permission} 的参数。
     *
     * @return 无法归类为已知形态时为空，上层按「不认识的请求一律拒绝」处理
     */
    static Optional<AcpPermissionRequest> parsePermission(JsonNode params) {
        var kiro = params.path("_meta").path("kiro");
        var kind = classify(kiro);
        if (kind == null) {
            return Optional.empty();
        }
        var toolCall = params.path("toolCall");
        var askId = text(kiro, "askId");
        if (askId == null) {
            // 没有 askId 就无法唯一标识这条请求，也无法落库，不当作已知请求
            return Optional.empty();
        }
        var files = new ArrayList<String>();
        for (var file : kiro.path("files")) {
            var path = text(file, "path");
            if (path != null) {
                files.add(path);
            }
        }
        var options = new ArrayList<AcpPermissionRequest.Option>();
        for (var option : params.path("options")) {
            options.add(
                    new AcpPermissionRequest.Option(
                            text(option, "optionId"), text(option, "name"), text(option, "kind")));
        }
        return Optional.of(
                new AcpPermissionRequest(
                        text(params, "sessionId"),
                        askId,
                        text(toolCall, "toolCallId"),
                        kind,
                        text(toolCall, "title"),
                        text(kiro.path("consent"), "resource"),
                        List.copyOf(files),
                        List.copyOf(options),
                        params));
    }

    /** 按 {@code _meta.kiro} 判断请求形态，不认识的返回 {@code null}。 */
    private static PermissionKind classify(JsonNode kiro) {
        if ("turn_approval".equals(text(kiro, "type"))) {
            return PermissionKind.TURN_APPROVAL;
        }
        var capability = text(kiro.path("consent"), "capability");
        if (capability == null) {
            return null;
        }
        return switch (capability) {
            case "fs_read" -> PermissionKind.FS_READ;
            case "fs_write" -> PermissionKind.FS_WRITE;
            case "shell" -> PermissionKind.SHELL;
            case "mcp" -> PermissionKind.MCP;
            default -> null;
        };
    }

    /** 消息片段的文本，缺失时为空串。 */
    private static String contentText(JsonNode update) {
        return update.path("content").path("text").asString("");
    }

    /** 读取字符串字段，字段缺失、为空节点或不是字符串时返回 {@code null}。 */
    static String text(JsonNode node, String field) {
        var value = node.get(field);
        return value != null && value.isString() ? value.asString() : null;
    }
}
