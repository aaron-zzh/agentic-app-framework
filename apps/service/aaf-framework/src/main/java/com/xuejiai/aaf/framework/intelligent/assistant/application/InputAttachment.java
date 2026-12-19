package com.xuejiai.aaf.framework.intelligent.assistant.application;

import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import com.xuejiai.aaf.framework.intelligent.agent.model.AgentMessage;

/**
 * 助理调用的图片输入。
 *
 * <p>框架只认可直接访问的 http(s) URL 或 data URL；平台文件由调用方在框架边界外解析为可访问地址或 base64，框架不依赖文件模块。 只允许
 * png、jpeg、webp，单次至多 {@value #MAX_COUNT} 张；data URL 解码后单张不超过 5 MB，http(s) URL 不下载、不校验大小。
 *
 * <p>校验通过后经 {@link #toAgentAttachments(List)} 转为 {@link AgentMessage.Attachment}，放进 {@link
 * InvocationProfile#userAttachments()}，由助理组装进首条用户消息。
 *
 * @param mediaType 图片 MIME 类型
 * @param url http(s) URL 或 data URL（{@code data:<mediaType>;base64,<数据>}）
 * @param altText 图片说明，可为空
 */
public record InputAttachment(String mediaType, String url, String altText) {

    /** 单次调用至多附带的图片数。 */
    public static final int MAX_COUNT = 8;

    /** data URL 解码后单张图片的字节上限（5 MB）。 */
    public static final long MAX_BYTES = 5L * 1024 * 1024;

    private static final Set<String> ALLOWED_MEDIA_TYPES =
            Set.of("image/png", "image/jpeg", "image/webp");

    private static final String DATA_PREFIX = "data:";
    private static final String BASE64_MARKER = ";base64,";

    public InputAttachment {
        if (mediaType == null || mediaType.isBlank()) {
            throw new IllegalArgumentException("附件 mediaType 不能为空");
        }
        mediaType = mediaType.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_MEDIA_TYPES.contains(mediaType)) {
            throw new IllegalArgumentException(
                    "附件只允许 image/png、image/jpeg、image/webp：" + mediaType);
        }
        if (url == null || url.isBlank()) {
            throw new IllegalArgumentException("附件 url 不能为空");
        }
        url = url.trim();
        if (url.regionMatches(true, 0, DATA_PREFIX, 0, DATA_PREFIX.length())) {
            requireDataUrl(url, mediaType);
        } else {
            requireHttpUrl(url);
        }
        altText = altText == null || altText.isBlank() ? null : altText.trim();
    }

    /** 校验数量并逐个转为 Agent 消息附件；空列表返回空列表。 */
    public static List<AgentMessage.Attachment> toAgentAttachments(
            List<InputAttachment> attachments) {
        Objects.requireNonNull(attachments, "attachments 不能为空");
        if (attachments.size() > MAX_COUNT) {
            throw new IllegalArgumentException(
                    "单次至多附带 %d 张图片，实际 %d 张".formatted(MAX_COUNT, attachments.size()));
        }
        return attachments.stream()
                .map(
                        attachment ->
                                Objects.requireNonNull(attachment, "attachments 不能包含空值")
                                        .toAgentAttachment())
                .toList();
    }

    /** 转为 Agent 消息附件：resourceId 由 url 稳定派生，说明文字作为附件名。 */
    public AgentMessage.Attachment toAgentAttachment() {
        var resourceId =
                "input-image:" + UUID.nameUUIDFromBytes(url.getBytes(StandardCharsets.UTF_8));
        return new AgentMessage.Attachment(
                AgentMessage.AttachmentType.IMAGE, resourceId, url, mediaType, altText);
    }

    private static void requireHttpUrl(String url) {
        URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException e) {
            throw new IllegalArgumentException("附件 url 格式无效");
        }
        var scheme = uri.getScheme() == null ? null : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            throw new IllegalArgumentException("附件 url 只接受 http(s) URL 或 data URL");
        }
        if (uri.getHost() == null || uri.getHost().isBlank()) {
            throw new IllegalArgumentException("附件 url 缺少主机名");
        }
    }

    private static void requireDataUrl(String url, String mediaType) {
        var markerIndex = url.indexOf(BASE64_MARKER);
        if (markerIndex < 0) {
            throw new IllegalArgumentException("附件 data URL 必须为 base64 编码");
        }
        // data:<类型>[;参数];base64,<数据>：类型取首个分号前的部分
        var header = url.substring(DATA_PREFIX.length(), markerIndex);
        var semicolon = header.indexOf(';');
        var declaredType =
                (semicolon < 0 ? header : header.substring(0, semicolon))
                        .trim()
                        .toLowerCase(Locale.ROOT);
        if (!mediaType.equals(declaredType)) {
            throw new IllegalArgumentException("附件 data URL 类型与 mediaType 不一致");
        }
        var data = url.substring(markerIndex + BASE64_MARKER.length());
        if (data.isEmpty()) {
            throw new IllegalArgumentException("附件 data URL 内容为空");
        }
        // 先按 base64 长度估算，避免为超限内容分配解码缓冲
        if ((long) data.length() / 4 * 3 > MAX_BYTES + 2) {
            throw new IllegalArgumentException("单张图片不得超过 5 MB");
        }
        byte[] decoded;
        try {
            decoded = Base64.getDecoder().decode(data);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("附件 data URL 不是有效的 base64");
        }
        if (decoded.length == 0) {
            throw new IllegalArgumentException("附件 data URL 内容为空");
        }
        if (decoded.length > MAX_BYTES) {
            throw new IllegalArgumentException("单张图片不得超过 5 MB");
        }
    }
}
