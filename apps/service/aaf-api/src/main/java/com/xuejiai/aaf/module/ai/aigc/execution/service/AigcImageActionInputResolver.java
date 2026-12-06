package com.xuejiai.aaf.module.ai.aigc.execution.service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcChannelSpecApi;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcSnippetApi;
import com.xuejiai.aaf.module.ai.aigc.execution.api.AigcActionCommand;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectApi;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectObjectView;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectView;

import lombok.RequiredArgsConstructor;

/**
 * 专业图像动作冻结前补全输入：蓝图动作默认参数、渠道尺寸、上游页面规划中的本页文字与风格片段。
 *
 * <p>结果写入 Run 的 effectiveInput，重试与恢复都从冻结值出发。未声明默认参数、未开启 pagePlanExcerpt、未选风格的项目输入保持原样。
 */
@Component
@RequiredArgsConstructor
public class AigcImageActionInputResolver {

    /** 动作默认参数中的指令：按项目首个渠道规格补宽高，不下传给模型。 */
    static final String USE_CHANNEL_SIZE = "useChannelSize";

    /** 动作默认参数中的指令：从上游已采用的规划文档摘取本序号内容拼入 prompt，由蓝图显式开启，不下传给模型。 */
    static final String PAGE_PLAN_EXCERPT = "pagePlanExcerpt";

    /** 风格片段 ID：动作参数优先（单页覆盖），其次项目交付要求中的默认风格。 */
    static final String STYLE_SNIPPET_ID = "styleSnippetId";

    private static final Set<String> IMAGE_ACTIONS =
            Set.of("image.generate", "image.edit", "image.highlight_generate");

    private static final String STYLE_REFERENCE_NOTE = "参考图仅借鉴配色、版式与质感，不复制其中的文字、标识与品牌信息。";

    private final AigcProjectApi projectApi;
    private final AigcChannelSpecApi channelSpecApi;
    private final AigcSnippetApi snippetApi;

    public ResolvedInput resolve(
            AigcProjectView project, AigcProjectObjectView object, AigcActionCommand command) {
        if (object == null || !IMAGE_ACTIONS.contains(command.actionKey())) {
            return new ResolvedInput(
                    command.actionArguments(), command.attachmentMediaVersionIds(), null);
        }
        var arguments =
                new LinkedHashMap<String, Object>(
                        projectApi.actionInputPreset(
                                project.id(), object.id(), command.actionKey()));
        arguments.putAll(command.actionArguments());
        applyChannelSize(project, arguments);

        var attachments = new ArrayList<>(command.attachmentMediaVersionIds());
        var appendix = new ArrayList<String>();
        // 蓝图开启按页摘取时，页面文字以已采用的规划文档为准，按对象序号取对应项
        if (Boolean.TRUE.equals(arguments.get(PAGE_PLAN_EXCERPT)) && object.instanceNo() != null) {
            projectApi.adoptedSourceDocumentContents(project.id(), object.id()).stream()
                    .map(document -> AigcPagePlanExcerpt.render(document, object.instanceNo()))
                    .filter(Objects::nonNull)
                    .forEach(appendix::add);
        }

        var styleSnippetId = styleSnippetId(arguments, project);
        if (styleSnippetId != null) {
            arguments.put(STYLE_SNIPPET_ID, styleSnippetId);
            var style = snippetApi.requireUsable(styleSnippetId, project.userId());
            if (style.content() != null && !style.content().isBlank()) {
                appendix.add("风格要求：" + style.content().trim());
            }
            if (!style.referenceMediaVersionIds().isEmpty()) {
                style.referenceMediaVersionIds().stream()
                        .filter(id -> !attachments.contains(id))
                        .forEach(attachments::add);
                appendix.add(STYLE_REFERENCE_NOTE);
            }
        }
        return new ResolvedInput(
                arguments, attachments, appendix.isEmpty() ? null : String.join("\n\n", appendix));
    }

    private void applyChannelSize(AigcProjectView project, Map<String, Object> arguments) {
        if (!Boolean.TRUE.equals(arguments.get(USE_CHANNEL_SIZE))
                || arguments.containsKey("width")
                || arguments.containsKey("height")
                || project.channelSpecVersionIds().isEmpty()) {
            return;
        }
        var channel =
                channelSpecApi.requirePublishedVersion(project.channelSpecVersionIds().getFirst());
        if (channel.width() != null && channel.height() != null) {
            arguments.put("width", channel.width());
            arguments.put("height", channel.height());
        }
    }

    private static Long styleSnippetId(Map<String, Object> arguments, AigcProjectView project) {
        var value = arguments.get(STYLE_SNIPPET_ID);
        if (value == null) {
            value = project.deliveryRequirements().get(STYLE_SNIPPET_ID);
        }
        return switch (value) {
            case null -> null;
            case Number number -> number.longValue();
            case String text when text.trim().matches("\\d+") -> Long.valueOf(text.trim());
            default ->
                    throw new BusinessException(
                            GlobalErrorCode.BAD_REQUEST, "styleSnippetId 必须是创作片段 ID");
        };
    }

    /** 生成 prompt 的唯一拼接规则：指令在前，页面内容与风格在后；预览与真实提交共用。 */
    public static String compose(String prompt, String promptAppendix) {
        if (promptAppendix == null || promptAppendix.isBlank()) {
            return prompt;
        }
        return prompt + "\n\n" + promptAppendix;
    }

    /** 冻结进 effectiveInput 的图像输入；promptAppendix（页面内容与风格）由 Tool 适配器拼接到生成 prompt 末尾。 */
    public record ResolvedInput(
            Map<String, Object> actionArguments,
            List<Long> attachmentMediaVersionIds,
            String promptAppendix) {

        public ResolvedInput {
            actionArguments = Collections.unmodifiableMap(new LinkedHashMap<>(actionArguments));
            attachmentMediaVersionIds = List.copyOf(attachmentMediaVersionIds);
        }
    }
}
