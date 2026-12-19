package com.xuejiai.aaf.framework.intelligent.assistant.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Base64;
import java.util.Collections;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import com.xuejiai.aaf.framework.intelligent.agent.model.AgentMessage;

class InputAttachmentTest {

    @ParameterizedTest
    @DisplayName("Given png/jpeg/webp 的 https URL When 构造附件 Then 通过校验")
    @ValueSource(strings = {"image/png", "image/jpeg", "IMAGE/WEBP"})
    void should_accept_allowed_image_types(String mediaType) {
        // 调用
        var attachment = new InputAttachment(mediaType, "https://cdn.example.com/a.png", "第一页");

        // 断言
        assertThat(attachment.mediaType()).isIn("image/png", "image/jpeg", "image/webp");
        assertThat(attachment.altText()).isEqualTo("第一页");
    }

    @ParameterizedTest
    @DisplayName("Given 非 png/jpeg/webp 类型 When 构造附件 Then 拒绝")
    @ValueSource(strings = {"image/gif", "application/pdf", "image/svg+xml"})
    void should_reject_unsupported_media_type(String mediaType) {
        assertThatThrownBy(() -> new InputAttachment(mediaType, "https://cdn.example.com/a", null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("只允许");
    }

    @ParameterizedTest
    @DisplayName("Given 非 http(s) 且非 data 的 URL When 构造附件 Then 拒绝")
    @ValueSource(strings = {"file:///etc/passwd", "ftp://example.com/a.png", "/tmp/a.png"})
    void should_reject_non_http_url(String url) {
        assertThatThrownBy(() -> new InputAttachment("image/png", url, null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("Given 合法的 png data URL When 构造附件 Then 通过校验")
    void should_accept_valid_data_url() {
        // 准备参数
        var url = dataUrl("image/png", new byte[] {1, 2, 3, 4});

        // 调用 + 断言
        assertThat(new InputAttachment("image/png", url, null).url()).isEqualTo(url);
    }

    @Test
    @DisplayName("Given data URL 声明类型与 mediaType 不一致 When 构造附件 Then 拒绝")
    void should_reject_data_url_with_mismatched_type() {
        var url = dataUrl("image/jpeg", new byte[] {1, 2, 3});

        assertThatThrownBy(() -> new InputAttachment("image/png", url, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("不一致");
    }

    @Test
    @DisplayName("Given data URL 不是 base64 编码 When 构造附件 Then 拒绝")
    void should_reject_non_base64_data_url() {
        assertThatThrownBy(() -> new InputAttachment("image/png", "data:image/png,abc", null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("base64");
    }

    @Test
    @DisplayName("Given data URL 解码后恰好 5MB When 构造附件 Then 通过校验")
    void should_accept_data_url_at_size_limit() {
        var url = dataUrl("image/webp", new byte[(int) InputAttachment.MAX_BYTES]);

        assertThat(new InputAttachment("image/webp", url, null).mediaType())
                .isEqualTo("image/webp");
    }

    @Test
    @DisplayName("Given data URL 解码后超过 5MB When 构造附件 Then 拒绝")
    void should_reject_data_url_over_size_limit() {
        var url = dataUrl("image/png", new byte[(int) InputAttachment.MAX_BYTES + 1]);

        assertThatThrownBy(() -> new InputAttachment("image/png", url, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("5 MB");
    }

    @Test
    @DisplayName("Given 9 张图片 When 转为消息附件 Then 拒绝")
    void should_reject_more_than_max_count() {
        // 准备参数
        var one = new InputAttachment("image/png", "https://cdn.example.com/a.png", null);
        var attachments = Collections.nCopies(InputAttachment.MAX_COUNT + 1, one);

        // 调用 + 断言
        assertThatThrownBy(() -> InputAttachment.toAgentAttachments(attachments))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("至多");
    }

    @Test
    @DisplayName("Given 8 张图片 When 转为消息附件 Then 全部转为 IMAGE 附件")
    void should_convert_to_agent_attachments() {
        // 准备参数
        var https = new InputAttachment("image/png", "https://cdn.example.com/a.png", "封面");
        var inline = new InputAttachment("image/jpeg", dataUrl("image/jpeg", new byte[] {9}), null);
        var attachments = new java.util.ArrayList<InputAttachment>();
        attachments.add(https);
        attachments.add(inline);
        attachments.addAll(Collections.nCopies(InputAttachment.MAX_COUNT - 2, https));

        // 调用
        List<AgentMessage.Attachment> converted = InputAttachment.toAgentAttachments(attachments);

        // 断言
        assertThat(converted).hasSize(InputAttachment.MAX_COUNT);
        var first = converted.get(0);
        assertThat(first.type()).isEqualTo(AgentMessage.AttachmentType.IMAGE);
        assertThat(first.signedUrl()).isEqualTo("https://cdn.example.com/a.png");
        assertThat(first.mimeType()).isEqualTo("image/png");
        assertThat(first.fileName()).isEqualTo("封面");
        assertThat(first.resourceId()).startsWith("input-image:");
        assertThat(converted.get(1).signedUrl()).startsWith("data:image/jpeg;base64,");
        assertThat(converted.get(1).resourceId()).isNotEqualTo(first.resourceId());
        // 同一 url 派生的 resourceId 稳定
        assertThat(converted.get(2).resourceId()).isEqualTo(first.resourceId());
    }

    @Test
    @DisplayName("Given 转换后的附件 When 组装 USER 消息 Then 消息携带图片附件")
    void should_build_user_message_with_attachments() {
        // 准备参数
        var attachments =
                InputAttachment.toAgentAttachments(
                        List.of(
                                new InputAttachment(
                                        "image/webp", "https://cdn.example.com/p1.webp", null)));

        // 调用
        var message = new AgentMessage("user:run-1", AgentMessage.Role.USER, "讲解", attachments);

        // 断言
        assertThat(message.attachments()).hasSize(1);
        assertThat(message.attachments().get(0).mimeType()).isEqualTo("image/webp");
    }

    private static String dataUrl(String mediaType, byte[] bytes) {
        return "data:" + mediaType + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }
}
