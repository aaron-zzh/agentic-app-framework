package com.xuejiai.aaf.framework.intelligent.shared.event.publication;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEvent;
import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEventStorePort.StoredExecutionEvent;
import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEventType;
import com.xuejiai.aaf.framework.intelligent.shared.event.publication.AafAiTaskEvent.Delivery;
import com.xuejiai.aaf.framework.intelligent.shared.event.publication.AafAiTaskEvent.ReferenceSafeData;

/**
 * 执行事实的唯一公共脱敏映射器；绝不透传内部 payload。
 *
 * <p>{@code content.draft.upsert} 的 {@code contentDelta} 仅在精确白名单工具、预览类型和参数事件匹配时公开；该字段是 live-only
 * 的已解码正文预览，非原始工具参数。
 */
@Component
public final class ExecutionEventPublicMapper {

    /** 工具声明的客户端指令键，与工具证据白名单（ToolResultEvidenceStore）保持一致。 */
    private static final String CLIENT_COMMAND_KEY = "clientCommand";

    private static final int CLIENT_COMMAND_MAX_LENGTH = 4096;

    public AafAiTaskEvent map(ExecutionEvent event) {
        return map(event, null, Delivery.LIVE_BEST_EFFORT);
    }

    public AafAiTaskEvent map(StoredExecutionEvent stored) {
        return map(stored.event(), stored.eventOffset(), Delivery.CURSOR_AT_LEAST_ONCE);
    }

    public AafAiTaskEvent projectionFailure(
            AafAiTaskEvent context, String executionId, long sequence, String errorCode) {
        return projectionTerminal(
                context,
                executionId,
                sequence,
                "FAILED",
                "aaf.task.failed",
                "PUBLIC_PROJECTION_FAILED",
                errorCode);
    }

    public AafAiTaskEvent projectionClosed(
            AafAiTaskEvent context, String executionId, long sequence, String status) {
        return projectionTerminal(
                context,
                executionId,
                sequence,
                status,
                "aaf.stream.closed",
                "PUBLIC_STREAM_CLOSED",
                "ASSISTANT_STREAM_CLOSED");
    }

    private AafAiTaskEvent projectionTerminal(
            AafAiTaskEvent context,
            String executionId,
            long sequence,
            String status,
            String type,
            String summaryCode,
            String errorCode) {
        var fallback = safeReference(executionId);
        return new AafAiTaskEvent(
                "projection:" + UUID.randomUUID(),
                context == null ? fallback : context.taskId(),
                context == null ? fallback : context.executionId(),
                context == null ? fallback : context.runId(),
                context == null ? fallback : context.sessionId(),
                Math.max(context == null ? 1 : context.sequence() + 1, sequence),
                null,
                status,
                type,
                1,
                AafAiTaskEvent.Audience.END_USER,
                Delivery.PROJECTION_ONLY,
                new ReferenceSafeData(
                        Map.of("summaryCode", summaryCode, "errorCode", safeCode(errorCode))),
                Instant.now(),
                // 投影兜底事件不属于任何执行或板上节点
                null,
                null);
    }

    private AafAiTaskEvent map(ExecutionEvent event, Long eventOffset, Delivery delivery) {
        var descriptor = AafAiTaskEventRegistry.descriptor(event.type());
        return new AafAiTaskEvent(
                event.eventId().value(),
                event.taskId() == null ? null : event.taskId().value(),
                event.executionId().value(),
                event.runId().value(),
                event.sessionId().value(),
                event.sequence(),
                eventOffset,
                event.status().name(),
                descriptor.type(),
                descriptor.version(),
                descriptor.audience(),
                delivery,
                new ReferenceSafeData(safeData(event)),
                event.createdAt(),
                // 透出节点身份与父执行：AG-UI 据此区分交付类节点与内部节点并合成 source 路径；
                // 暴露的是 nodeId / roleKey / skillKey 这类稳定或展示用标签，不含原始 agentId
                event.parentExecutionId() == null ? null : event.parentExecutionId().value(),
                event.nodeIdentity());
    }

    private static Map<String, Object> safeData(ExecutionEvent event) {
        var source = event.payload().values();
        var safe = new LinkedHashMap<String, Object>();
        safe.put("summaryCode", event.type().name());
        copyText(source, safe, "skillKey");
        copyText(source, safe, "taskStatus");
        copyText(source, safe, "phase");
        copyText(source, safe, "stage");
        switch (event.type()) {
            case MESSAGE_STARTED -> safe.put("messageId", event.executionId().value());
            case MESSAGE_DELTA -> {
                safe.put("messageId", event.executionId().value());
                copyText(source, safe, "replyId");
                safe.put("contentLength", textLength(source.get("delta")));
            }
            case MESSAGE_COMPLETED -> {
                safe.put("messageId", event.executionId().value());
                copyText(source, safe, "replyId");
                safe.put("contentLength", textLength(source.get("text")));
            }
            case MODEL_CALL_COMPLETED -> {
                // AAF-114 #11412 诊断入口：modelId 是 AAF 内部稳定模型规格标识（ModelSpec.modelId），不是
                // 供应商原始模型名或凭据；token/耗时数据同样是安全展示粒度，不透传 provider 原始 usage 结构。
                copyText(source, safe, "modelId");
                copyPositiveLong(source, safe, "inputTokens");
                copyPositiveLong(source, safe, "outputTokens");
                copyPositiveLong(source, safe, "cachedTokens");
                copyDouble(source, safe, "durationSeconds");
            }
            case TOOL_CALL_STARTED, TOOL_CALL_COMPLETED, TOOL_CALL_FAILED -> {
                copyText(source, safe, "toolCallId");
                copyText(source, safe, "toolName");
                copyText(source, safe, "resultState");
                copyText(source, safe, "artifactState");
                copyText(source, safe, "artifactType");
                copyPositiveLong(source, safe, "artifactId");
                copyPositiveLong(source, safe, "artifactVersionId");
                copyBoolean(source, safe, "reversible");
                if (event.type() == ExecutionEventType.TOOL_CALL_COMPLETED) {
                    copyClientCommand(source, safe);
                }
            }
            case TOOL_CALL_ARGS_DELTA, TOOL_CALL_ARGS_COMPLETED ->
                    copyContentDraftPreview(event.type(), source, safe);
            case AUTHORIZATION_REQUESTED,
                    AUTHORIZATION_GRANTED,
                    AUTHORIZATION_DENIED,
                    AUTHORIZATION_REVOKED,
                    APPROVAL_REQUESTED,
                    APPROVAL_RESOLVED -> {
                copyText(source, safe, "approvalId");
                copyText(source, safe, "toolCallId");
                copyText(source, safe, "toolName");
                copyText(source, safe, "action");
                copyText(source, safe, "decision");
                copyBoolean(source, safe, "reversible");
                if (event.type() == ExecutionEventType.AUTHORIZATION_DENIED) {
                    copyUserFeedback(source, safe);
                }
            }
            case CLARIFICATION_REQUESTED,
                    CLARIFICATION_UPDATED,
                    CLARIFICATION_RESOLVED,
                    CLARIFICATION_CANCELED,
                    CLARIFICATION_EXPIRED -> {
                copyText(source, safe, "requestId");
                copyText(source, safe, "nodeId");
                copyPositiveLong(source, safe, "completedFieldCount");
                copyPositiveLong(source, safe, "requiredFieldCount");
            }
            case ITERATION_EVALUATED, ITERATION_STOPPED -> {
                copyText(source, safe, "groupId");
                copyPositiveLong(source, safe, "iteration");
                copyText(source, safe, "decision");
                copyText(source, safe, "stopReason");
            }
            case EXECUTION_PROMOTED -> {
                copyText(source, safe, "promotedTaskId");
                copyText(source, safe, "taskStatus");
                copyText(source, safe, "executionStatus");
                copyText(source, safe, "roleKey");
                copyText(source, safe, "shape");
                copyText(source, safe, "trigger");
                copyText(source, safe, "pendingToolName");
            }
            case COMMAND_REJECTED -> safe.put("errorCode", "ASSISTANT_COMMAND_REJECTED");
            case RUN_FAILED, EXECUTION_FAILED ->
                    safe.put("errorCode", "ASSISTANT_EXECUTION_FAILED");
            case ROLE_RESOLVED -> {
                copyText(source, safe, "roleKey");
                copyText(source, safe, "roleName");
                copyText(source, safe, "routeConstraint");
                copyText(source, safe, "interactionMode");
                copyText(source, safe, "selectedBy");
            }
            case ROLE_SWITCHED -> {
                copyText(source, safe, "fromRoleKey");
                copyText(source, safe, "toRoleKey");
                copyText(source, safe, "toRoleName");
                copyText(source, safe, "reason");
            }
            default -> {
                // 未显式注册的 payload 字段一律不公开。
            }
        }
        return safe;
    }

    private static void copyContentDraftPreview(
            ExecutionEventType eventType, Map<String, Object> source, Map<String, Object> target) {
        if (!"content.draft.upsert".equals(source.get("toolName"))
                || !"CONTENT_DRAFT".equals(source.get("previewKind"))) {
            return;
        }
        var previewValue =
                switch (eventType) {
                    case TOOL_CALL_ARGS_DELTA ->
                            source.get("contentDelta") instanceof String contentDelta
                                    ? contentDelta
                                    : null;
                    case TOOL_CALL_ARGS_COMPLETED ->
                            Boolean.TRUE.equals(source.get("contentPreviewCompleted"))
                                    ? Boolean.TRUE
                                    : null;
                    default -> null;
                };
        if (previewValue == null) {
            return;
        }
        copyText(source, target, "toolCallId");
        copyText(source, target, "toolName");
        target.put("previewKind", "CONTENT_DRAFT");
        if (previewValue instanceof String contentDelta) {
            target.put("contentDelta", contentDelta);
        } else {
            target.put("contentPreviewCompleted", true);
        }
    }

    /** 工具声明的客户端指令：证据层已限长，这里只放行单行非空字符串。 */
    private static void copyClientCommand(Map<String, Object> source, Map<String, Object> target) {
        var value = source.get(CLIENT_COMMAND_KEY);
        if (value instanceof String text
                && !text.isBlank()
                && !text.contains("\n")
                && text.length() <= CLIENT_COMMAND_MAX_LENGTH) {
            target.put(CLIENT_COMMAND_KEY, text);
        }
    }

    private static void copyText(
            Map<String, Object> source, Map<String, Object> target, String key) {
        var value = source.get(key);
        if (value instanceof String text && !text.isBlank() && !text.contains("\n")) {
            target.put(key, text.length() <= 256 ? text : text.substring(0, 256));
        }
    }

    private static void copyUserFeedback(Map<String, Object> source, Map<String, Object> target) {
        var value = source.get("feedback");
        if (!(value instanceof String text) || text.isBlank()) {
            return;
        }
        var normalized = text.trim();
        var codePointCount = normalized.codePointCount(0, normalized.length());
        target.put(
                "feedback",
                codePointCount <= 1000
                        ? normalized
                        : normalized.substring(0, normalized.offsetByCodePoints(0, 1000)));
    }

    private static void copyPositiveLong(
            Map<String, Object> source, Map<String, Object> target, String key) {
        var value = source.get(key);
        if (value instanceof Number number && number.longValue() >= 0) {
            target.put(key, number.longValue());
        }
    }

    private static void copyBoolean(
            Map<String, Object> source, Map<String, Object> target, String key) {
        var value = source.get(key);
        if (value instanceof Boolean flag) {
            target.put(key, flag);
        }
    }

    private static void copyDouble(
            Map<String, Object> source, Map<String, Object> target, String key) {
        var value = source.get(key);
        if (value instanceof Number number && number.doubleValue() >= 0) {
            target.put(key, number.doubleValue());
        }
    }

    private static int textLength(Object value) {
        if (!(value instanceof String text)) {
            return 0;
        }
        return text.codePointCount(0, text.length());
    }

    private static String safeReference(String value) {
        return value == null || value.isBlank() ? "unknown:" + UUID.randomUUID() : value;
    }

    private static String safeCode(String value) {
        if (value == null || !value.matches("[A-Z0-9_.-]{1,128}")) {
            return "ASSISTANT_PUBLIC_PROJECTION_FAILED";
        }
        return value;
    }
}
