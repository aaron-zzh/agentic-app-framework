package com.xuejiai.aaf.framework.intelligent.shared.event;

import java.util.Map;
import java.util.Set;

/**
 * "仅实时"事件的唯一判定入口：这些事件只经实时端口转发，不写入 ai_task_event、不参与重放。
 *
 * <ul>
 *   <li>{@code MESSAGE_DELTA}、{@code REASONING_DELTA}：完整文本由 {@code MESSAGE_COMPLETED} 携带，思考过程不持久化
 *   <li>{@code content.draft.upsert} 的正文预览参数事件：已解码的 {@code contentDelta} 与预览完成标记，草稿正文以工具结果为准
 * </ul>
 *
 * <p>判定与 ownerType 无关：预览参数事件由 Mapper 以 AGENT 身份产生。
 */
public final class LiveOnlyExecutionEvents {

    private static final String CONTENT_DRAFT_TOOL = "content.draft.upsert";
    private static final String CONTENT_DRAFT_PREVIEW = "CONTENT_DRAFT";
    private static final Set<String> PREVIEW_DELTA_KEYS =
            Set.of("replyId", "toolCallId", "toolName", "previewKind", "contentDelta");
    private static final Set<String> PREVIEW_COMPLETED_KEYS =
            Set.of("replyId", "toolCallId", "toolName", "previewKind", "contentPreviewCompleted");

    private LiveOnlyExecutionEvents() {}

    /** 是否为仅实时事件（不落库）。 */
    public static boolean isLiveOnly(ExecutionEvent event) {
        return switch (event.type()) {
            case MESSAGE_DELTA, REASONING_DELTA -> true;
            case TOOL_CALL_ARGS_DELTA, TOOL_CALL_ARGS_COMPLETED -> isContentDraftPreview(event);
            default -> false;
        };
    }

    private static boolean isContentDraftPreview(ExecutionEvent event) {
        var values = event.payload().values();
        if (!CONTENT_DRAFT_TOOL.equals(values.get("toolName"))
                || !CONTENT_DRAFT_PREVIEW.equals(values.get("previewKind"))) {
            return false;
        }
        if (event.type() == ExecutionEventType.TOOL_CALL_ARGS_DELTA) {
            return onlyKeys(values, PREVIEW_DELTA_KEYS)
                    && values.get("contentDelta") instanceof String;
        }
        return onlyKeys(values, PREVIEW_COMPLETED_KEYS)
                && Boolean.TRUE.equals(values.get("contentPreviewCompleted"));
    }

    private static boolean onlyKeys(Map<String, Object> values, Set<String> allowedKeys) {
        return !values.isEmpty() && allowedKeys.containsAll(values.keySet());
    }
}
