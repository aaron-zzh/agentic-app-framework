package com.xuejiai.aaf.framework.intelligent.assistant.application;

import static com.xuejiai.aaf.framework.intelligent.assistant.application.AssistantDefinitionFixtures.defaultUser;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import com.xuejiai.aaf.framework.intelligent.agent.model.AgentMessage;
import com.xuejiai.aaf.framework.intelligent.agent.model.ModelSelectionRequirement;
import com.xuejiai.aaf.framework.intelligent.assistant.model.AssistantDefinition;
import com.xuejiai.aaf.framework.intelligent.assistant.model.CompletionCriteria;
import com.xuejiai.aaf.framework.intelligent.assistant.model.MemoryStrategy;
import com.xuejiai.aaf.framework.intelligent.assistant.model.TaskModelSelection;
import com.xuejiai.aaf.framework.intelligent.cognition.model.MemoryRecord.MemorySubject;
import com.xuejiai.aaf.framework.intelligent.cognition.model.MemoryRecord.SubjectKind;
import com.xuejiai.aaf.framework.intelligent.core.model.AiModel;
import com.xuejiai.aaf.framework.intelligent.core.model.CapabilityRouter;
import com.xuejiai.aaf.framework.intelligent.core.model.CapabilityRoutingContext;
import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEvent.ControlMode;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.AssistantId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.ConversationId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.CorrelationId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.ExecutionId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.IdempotencyKey;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.RunId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.SessionId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.TaskId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.TenantId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.UserId;

class AssistantApplicationServiceTest {

    @Test
    @DisplayName("Given 助理开启长期记忆且主体是登录用户 When 判断是否启用 Then 启用")
    void should_enable_long_term_memory_for_user_subject() {
        var definition = definitionWithLongTermMemory(true);
        var command = command(userSubject("20"), new UserId("20"));

        assertThat(AssistantApplicationService.longTermMemoryEnabled(command, definition)).isTrue();
    }

    @Test
    @DisplayName("Given 助理开启长期记忆但主体是访客 When 判断是否启用 Then 降级为短期上下文不启用")
    void should_disable_long_term_memory_for_visitor_subject_even_if_assistant_allows_it() {
        var definition = definitionWithLongTermMemory(true);
        var command = command(visitorSubject("channel-visitor-1"), new UserId("999"));

        assertThat(AssistantApplicationService.longTermMemoryEnabled(command, definition))
                .isFalse();
    }

    @Test
    @DisplayName("Given 助理未开启长期记忆且主体是登录用户 When 判断是否启用 Then 不启用")
    void should_disable_long_term_memory_when_assistant_does_not_allow_it() {
        var definition = definitionWithLongTermMemory(false);
        var command = command(userSubject("20"), new UserId("20"));

        assertThat(AssistantApplicationService.longTermMemoryEnabled(command, definition))
                .isFalse();
    }

    @Test
    @DisplayName("Given 带图片附件且助理模型不支持 VISION When 解析执行模型 Then 改选系统默认视觉模型")
    void should_reselect_vision_model_when_selected_model_lacks_vision() {
        // 准备参数
        var router = mock(CapabilityRouter.class);
        var chatModel = model(1L, "deepseek:chat", "CHAT");
        var visionModel = model(2L, "qwen:vl", "CHAT,VISION");
        var invocation = AssistantInvocation.of(commandWithAttachments(imageAttachments()));

        // mock 方法
        when(router.resolve(any()))
                .thenAnswer(
                        call -> {
                            CapabilityRoutingContext ctx = call.getArgument(0);
                            return CapabilityRoutingContext.CAP_VISION.equals(ctx.capability())
                                    ? visionModel
                                    : chatModel;
                        });

        // 调用
        var selected =
                AssistantApplicationService.resolveExecutionModel(
                        router,
                        invocation.command(),
                        invocation,
                        defaultUser(),
                        ModelSelectionRequirement.balanced());

        // 断言
        assertThat(selected).isSameAs(visionModel);
        var contexts = ArgumentCaptor.forClass(CapabilityRoutingContext.class);
        verify(router, times(2)).resolve(contexts.capture());
        var reselect = contexts.getAllValues().get(1);
        assertThat(reselect.capability()).isEqualTo(CapabilityRoutingContext.CAP_VISION);
        assertThat(reselect.explicitModelId()).isNull();
        assertThat(reselect.orchestrationModelId()).isNull();
    }

    @Test
    @DisplayName("Given 带图片附件且助理模型支持 VISION When 解析执行模型 Then 沿用助理模型不改选")
    void should_keep_selected_model_when_it_supports_vision() {
        // 准备参数
        var router = mock(CapabilityRouter.class);
        var visionModel = model(2L, "qwen:vl", "CHAT,VISION");
        var invocation = AssistantInvocation.of(commandWithAttachments(imageAttachments()));

        // mock 方法
        when(router.resolve(any())).thenReturn(visionModel);

        // 调用
        var selected =
                AssistantApplicationService.resolveExecutionModel(
                        router,
                        invocation.command(),
                        invocation,
                        defaultUser(),
                        ModelSelectionRequirement.balanced());

        // 断言
        assertThat(selected).isSameAs(visionModel);
        verify(router, times(1)).resolve(any());
    }

    @Test
    @DisplayName("Given 无附件且助理模型不支持 VISION When 解析执行模型 Then 沿用助理模型")
    void should_keep_chat_model_when_no_attachments() {
        // 准备参数
        var router = mock(CapabilityRouter.class);
        var chatModel = model(1L, "deepseek:chat", "CHAT");
        var invocation = AssistantInvocation.of(commandWithAttachments(List.of()));

        // mock 方法
        when(router.resolve(any())).thenReturn(chatModel);

        // 调用
        var selected =
                AssistantApplicationService.resolveExecutionModel(
                        router,
                        invocation.command(),
                        invocation,
                        defaultUser(),
                        ModelSelectionRequirement.balanced());

        // 断言
        assertThat(selected).isSameAs(chatModel);
        verify(router, times(1)).resolve(any());
    }

    @Test
    @DisplayName("Given 带图片附件且没有可用视觉模型 When 解析执行模型 Then 明确报错")
    void should_fail_when_no_vision_model_available() {
        // 准备参数
        var router = mock(CapabilityRouter.class);
        var chatModel = model(1L, "deepseek:chat", "CHAT");
        var invocation = AssistantInvocation.of(commandWithAttachments(imageAttachments()));

        // mock 方法
        when(router.resolve(any()))
                .thenAnswer(
                        call -> {
                            CapabilityRoutingContext ctx = call.getArgument(0);
                            if (CapabilityRoutingContext.CAP_VISION.equals(ctx.capability())) {
                                throw new IllegalArgumentException("模型不存在: openai:gpt-4o");
                            }
                            return chatModel;
                        });

        // 调用 + 断言
        assertThatThrownBy(
                        () ->
                                AssistantApplicationService.resolveExecutionModel(
                                        router,
                                        invocation.command(),
                                        invocation,
                                        defaultUser(),
                                        ModelSelectionRequirement.balanced()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("没有可用的视觉模型");
    }

    @Test
    @DisplayName("Given 调用画像携带图片附件 When 构造助理调用 Then 附件进入 userAttachments")
    void should_carry_attachments_into_invocation() {
        // 准备参数
        var attachments = imageAttachments();

        // 调用
        var invocation = AssistantInvocation.of(commandWithAttachments(attachments));

        // 断言
        assertThat(invocation.userAttachments()).isEqualTo(attachments);
        assertThat(invocation.userAttachments().get(0).type())
                .isEqualTo(AgentMessage.AttachmentType.IMAGE);
    }

    private static List<AgentMessage.Attachment> imageAttachments() {
        return InputAttachment.toAgentAttachments(
                List.of(new InputAttachment("image/png", "https://cdn.example.com/p1.png", "第一页")));
    }

    private static AiModel model(Long id, String modelId, String capabilities) {
        var model = new AiModel();
        model.setId(id);
        model.setModelId(modelId);
        model.setCapabilities(capabilities);
        return model;
    }

    private static AssistantCommand commandWithAttachments(
            List<AgentMessage.Attachment> attachments) {
        return new AssistantCommand(
                AssistantCommand.Operation.START,
                new TenantId("10"),
                new UserId("20"),
                userSubject("20"),
                new AssistantId("system.assistant.default-user"),
                new ConversationId("conversation-1"),
                new SessionId("session-1"),
                new TaskId("task-1"),
                new ExecutionId("execution-1"),
                new RunId("run-1"),
                null,
                new CorrelationId("correlation-1"),
                null,
                new IdempotencyKey("idempotency-1"),
                ControlMode.READ_ONLY,
                null,
                null,
                0,
                "讲解这页",
                CompletionCriteria.responseDelivered(),
                List.of(),
                TaskModelSelection.auto(),
                InvocationProfile.coordinator(
                        null,
                        AssistantInvocation.MemoryMode.DISABLED,
                        attachments,
                        com.xuejiai.aaf.framework.intelligent.assistant.model.ExecutionIntent
                                .conversationalAuto(null, null)),
                Instant.parse("2026-08-01T12:00:00Z"));
    }

    private static AssistantDefinition definitionWithLongTermMemory(boolean longTermEnabled) {
        var template = defaultUser();
        var strategy =
                longTermEnabled ? MemoryStrategy.hybridDefault() : MemoryStrategy.knowledgeOnly();
        return new AssistantDefinition(
                template.assistantId(),
                template.systemKey(),
                template.sourceSystemKey(),
                template.ownership(),
                template.version(),
                template.maintainer(),
                template.persona(),
                template.roles(),
                template.assistantSkillBindings(),
                template.assistantToolKeys(),
                template.defaultRoleKey(),
                strategy,
                template.modelId(),
                template.toolPolicy(),
                template.supportedControlModes(),
                template.defaultRiskPolicy(),
                template.lifecycle(),
                template.knowledgeBaseIds());
    }

    private static MemorySubject userSubject(String userId) {
        return new MemorySubject(new TenantId("10"), SubjectKind.USER, userId);
    }

    private static MemorySubject visitorSubject(String visitorId) {
        return new MemorySubject(new TenantId("10"), SubjectKind.VISITOR, visitorId);
    }

    private static AssistantCommand command(MemorySubject memorySubject, UserId userId) {
        return new AssistantCommand(
                AssistantCommand.Operation.START,
                new TenantId("10"),
                userId,
                memorySubject,
                new AssistantId("system.assistant.default-user"),
                new ConversationId("conversation-1"),
                new SessionId("session-1"),
                new TaskId("task-1"),
                new ExecutionId("execution-1"),
                new RunId("run-1"),
                null,
                new CorrelationId("correlation-1"),
                null,
                new IdempotencyKey("idempotency-1"),
                ControlMode.READ_ONLY,
                null,
                null,
                0,
                "你好",
                CompletionCriteria.responseDelivered(),
                List.of(),
                TaskModelSelection.auto(),
                InvocationProfile.coordinator(
                        null,
                        AssistantInvocation.MemoryMode.DEFAULT,
                        List.of(),
                        com.xuejiai.aaf.framework.intelligent.assistant.model.ExecutionIntent
                                .conversationalAuto(null, null)),
                Instant.parse("2026-08-01T12:00:00Z"));
    }
}
