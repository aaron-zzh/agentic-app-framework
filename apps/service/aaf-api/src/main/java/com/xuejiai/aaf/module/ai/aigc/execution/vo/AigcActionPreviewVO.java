package com.xuejiai.aaf.module.ai.aigc.execution.vo;

import java.util.List;
import java.util.Map;

/**
 * 动作提交前的最终输入预览，与真正冻结 Run 时使用同一套解析。
 *
 * @param prompt 用户或模板指令
 * @param promptAppendix 服务端拼入的页面内容与风格，没有时为空
 * @param finalPrompt 实际发给模型的完整提示词
 * @param actionArguments 合并默认参数与渠道尺寸后的参数
 * @param attachmentMediaVersionIds 含风格参考图在内的参考媒体
 */
public record AigcActionPreviewVO(
        String prompt,
        String promptAppendix,
        String finalPrompt,
        Map<String, Object> actionArguments,
        List<Long> attachmentMediaVersionIds) {}
