package com.xuejiai.aaf.module.ai.aigc.execution.service;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;

import tools.jackson.core.type.TypeReference;

/**
 * 从已采用的页面规划文档中取出指定序号页面的文字，拼成生图 prompt 片段。
 *
 * <p>页面规划约定为 Markdown 正文加一个 {@code json} 代码块，代码块内 {@code pages[].index} 与宣传页对象的 instanceNo 对应。
 * 文档中没有 json 代码块时视为非页面规划，返回 {@code null}；有代码块但缺少本页或本页待补资料时直接拒绝生成。
 */
final class AigcPagePlanExcerpt {

    private static final Pattern JSON_BLOCK =
            Pattern.compile("```json\\s*(\\{.*?})\\s*```", Pattern.DOTALL);

    private AigcPagePlanExcerpt() {}

    static String render(String document, int pageIndex) {
        if (document == null) {
            return null;
        }
        var matcher = JSON_BLOCK.matcher(document);
        if (!matcher.find()) {
            return null;
        }
        Map<String, Object> plan;
        try {
            plan =
                    JsonUtils.parseObject(
                            matcher.group(1), new TypeReference<Map<String, Object>>() {});
        } catch (RuntimeException failure) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "页面规划的 json 代码块无法解析，请修正后重新采用");
        }
        var page =
                list(plan.get("pages")).stream()
                        .filter(Map.class::isInstance)
                        .map(AigcPagePlanExcerpt::asMap)
                        .filter(candidate -> number(candidate.get("index")) == pageIndex)
                        .findFirst()
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.BAD_REQUEST,
                                                "页面规划中没有第 " + pageIndex + " 页的内容"));
        if ("NEEDS_INPUT".equals(page.get("status"))) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST,
                    "页面规划第 " + pageIndex + " 页缺少资料：" + text(page.get("missing")) + "，补充后再生成");
        }
        var out = new StringBuilder("页面内容（第 ").append(pageIndex).append(" 页");
        var role = text(page.get("role"));
        if (!role.isEmpty()) {
            out.append("，页面角色 ").append(role);
        }
        out.append("）：");
        appendLine(out, "主标题", page.get("headline"));
        appendLine(out, "副标题", page.get("subheadline"));
        for (var block : list(page.get("blocks"))) {
            if (!(block instanceof Map<?, ?>)) {
                continue;
            }
            var blockMap = asMap(block);
            var items =
                    String.join(
                            "；",
                            list(blockMap.get("items")).stream()
                                    .map(AigcPagePlanExcerpt::text)
                                    .filter(item -> !item.isEmpty())
                                    .toList());
            var title = text(blockMap.get("title"));
            out.append("\n- ").append(title);
            if (!items.isEmpty()) {
                out.append(title.isEmpty() ? "" : "：").append(items);
            }
        }
        appendLine(out, "CTA", page.get("cta"));
        var style = asMap(plan.get("style"));
        var theme = text(style.get("theme"));
        if (!theme.isEmpty()) {
            out.append("\n整组风格：").append(theme);
        }
        return out.toString();
    }

    private static void appendLine(StringBuilder out, String label, Object value) {
        var text = text(value);
        if (!text.isEmpty()) {
            out.append('\n').append(label).append("：").append(text);
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> asMap(Object value) {
        return value instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
    }

    private static List<?> list(Object value) {
        return value instanceof List<?> list ? list : List.of();
    }

    private static long number(Object value) {
        return value instanceof Number number ? number.longValue() : -1;
    }

    private static String text(Object value) {
        return switch (value) {
            case null -> "";
            case List<?> list -> String.join("、", list.stream().map(Objects::toString).toList());
            default -> value.toString().trim();
        };
    }
}
