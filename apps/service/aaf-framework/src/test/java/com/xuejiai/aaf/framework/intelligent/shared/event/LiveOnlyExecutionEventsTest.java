package com.xuejiai.aaf.framework.intelligent.shared.event;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEvent.ControlMode;
import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEvent.ExecutionEventStatus;
import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEvent.OwnerType;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.AssistantId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.ConversationId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.CorrelationId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.EventId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.ExecutionId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.RunId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.SessionId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.TaskId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.TenantId;

class LiveOnlyExecutionEventsTest {

    @Test
    @DisplayName("Given AGENT 产生的 content 草稿预览参数事件 When 判定 Then 仅实时而普通参数事件仍落库")
    void should_treat_agent_content_draft_preview_as_live_only() {
        var previewDelta =
                event(
                        ExecutionEventType.TOOL_CALL_ARGS_DELTA,
                        Map.of(
                                "replyId", "reply-1",
                                "toolCallId", "call-1",
                                "toolName", "content.draft.upsert",
                                "previewKind", "CONTENT_DRAFT",
                                "contentDelta", "正文"));
        var previewCompleted =
                event(
                        ExecutionEventType.TOOL_CALL_ARGS_COMPLETED,
                        Map.of(
                                "replyId", "reply-1",
                                "toolCallId", "call-1",
                                "toolName", "content.draft.upsert",
                                "previewKind", "CONTENT_DRAFT",
                                "contentPreviewCompleted", true));
        var ordinaryArguments =
                event(
                        ExecutionEventType.TOOL_CALL_ARGS_DELTA,
                        Map.of("toolCallId", "call-2", "toolName", "search", "deltaLength", 1));

        assertThat(LiveOnlyExecutionEvents.isLiveOnly(previewDelta)).isTrue();
        assertThat(LiveOnlyExecutionEvents.isLiveOnly(previewCompleted)).isTrue();
        assertThat(LiveOnlyExecutionEvents.isLiveOnly(ordinaryArguments)).isFalse();
        assertThat(
                        LiveOnlyExecutionEvents.isLiveOnly(
                                event(ExecutionEventType.MESSAGE_DELTA, Map.of())))
                .isTrue();
    }

    private static ExecutionEvent event(ExecutionEventType type, Map<String, Object> payload) {
        return new ExecutionEvent(
                new EventId("event-1"),
                new TenantId("tenant-1"),
                new ConversationId("conversation-1"),
                new SessionId("session-1"),
                new TaskId("task-1"),
                new ExecutionId("execution-1"),
                new RunId("run-1"),
                null,
                1,
                type,
                ExecutionEventStatus.RUNNING,
                ControlMode.COLLABORATIVE,
                OwnerType.AGENT,
                new AssistantId("assistant-1"),
                null,
                null,
                new CorrelationId("correlation-1"),
                null,
                null,
                new ExecutionEventPayload(payload),
                Instant.parse("2026-09-20T00:00:00Z"));
    }
}
