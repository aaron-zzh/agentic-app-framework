package com.xuejiai.aaf.module.sdoc.media;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 从演示快照读出各页（AAF-144）：页序以分页视图 {@code layouts.paged.pages} 为准，每页的 {@code source} 指向页 section，{@code
 * narration} 指向配音单元（与 {@code PresentationImportHandler} 的组装一致）；页没有写 narration 时取 section 子单元中
 * {@code semantic = narration} 的第一个。
 */
public final class PresentationPages {

    private static final int MAX_DEPTH = 8;

    private PresentationPages() {}

    /**
     * 一页。
     *
     * @param index 页序（从 0 起）
     * @param pageId 分页视图中的页 id
     * @param sectionId 页 section 单元 id；没有时为空
     * @param narrationId 配音单元 id；没有时为空
     * @param title 页标题（section 的 title）
     * @param text 页上提取的文字（标题、正文），不含讲稿
     * @param narration 配音单元的 data（只读副本）；没有时为空 Map
     */
    public record Page(
            int index,
            String pageId,
            String sectionId,
            String narrationId,
            String title,
            String text,
            Map<String, Object> narration) {}

    /** 快照中的全部页，按分页视图顺序（导出 #14407 也用）。 */
    public static List<Page> read(Map<String, Object> snapshot) {
        var units = unitsOf(snapshot);
        var pages = new ArrayList<Page>();
        var index = 0;
        for (var raw : pagesOf(snapshot)) {
            var page = raw instanceof Map<?, ?> map ? map : Map.of();
            var section = stringOf(page.get("source"));
            if (section != null && !units.containsKey(section)) {
                section = null;
            }
            var narration = stringOf(page.get("narration"));
            if (narration == null || !isNarration(units.get(narration))) {
                narration = section == null ? null : findNarration(units, section);
            }
            var sectionData = section == null ? Map.of() : dataOf(units.get(section));
            var text = new StringBuilder();
            if (section != null) {
                collectText(units, section, text, 0);
            }
            pages.add(
                    new Page(
                            index++,
                            stringOf(page.get("id")),
                            section,
                            narration,
                            stringOf(sectionData.get("title")),
                            text.toString().strip(),
                            narration == null ? Map.of() : copy(dataOf(units.get(narration)))));
        }
        return pages;
    }

    /** 内容层单元表。 */
    public static Map<?, ?> unitsOf(Map<String, Object> snapshot) {
        return snapshot.get("content") instanceof Map<?, ?> content
                        && content.get("units") instanceof Map<?, ?> units
                ? units
                : Map.of();
    }

    private static List<?> pagesOf(Map<String, Object> snapshot) {
        return snapshot.get("layouts") instanceof Map<?, ?> layouts
                        && layouts.get("paged") instanceof Map<?, ?> paged
                        && paged.get("pages") instanceof List<?> list
                ? list
                : List.of();
    }

    private static String findNarration(Map<?, ?> units, String section) {
        for (var child : childrenOf(units.get(section))) {
            if (isNarration(units.get(child))) {
                return child;
            }
        }
        return null;
    }

    /** 收集标题与正文：heading.text、text.paragraphs[].text，子 section 递归；跳过配音单元与注释单元（AI 解读等不是页上的文字）。 */
    private static void collectText(Map<?, ?> units, String id, StringBuilder out, int depth) {
        if (depth > MAX_DEPTH) {
            return;
        }
        var unit = units.get(id);
        if (!(unit instanceof Map<?, ?> map) || isNarration(unit) || isAnnotation(unit)) {
            return;
        }
        var data = dataOf(unit);
        if (data.get("text") instanceof String text && !text.isBlank()) {
            out.append(text.strip()).append('\n');
        }
        if (data.get("paragraphs") instanceof List<?> paragraphs) {
            for (var paragraph : paragraphs) {
                if (paragraph instanceof Map<?, ?> p
                        && p.get("text") instanceof String text
                        && !text.isBlank()) {
                    out.append(text.strip()).append('\n');
                }
            }
        }
        if (depth > 0
                && "section".equals(map.get("semantic"))
                && data.get("title") instanceof String t) {
            out.append(t.strip()).append('\n');
        }
        for (var child : childrenOf(unit)) {
            collectText(units, child, out, depth + 1);
        }
    }

    static boolean isNarration(Object unit) {
        return unit instanceof Map<?, ?> map && "narration".equals(map.get("semantic"));
    }

    /** 注释单元的语义（AAF-145 #14506）：挂在页 section 下，不属于页上内容，不参与页文字、导出与字幕。 */
    static final String ANNOTATION = "annotation";

    static boolean isAnnotation(Object unit) {
        return unit instanceof Map<?, ?> map && ANNOTATION.equals(map.get("semantic"));
    }

    /**
     * 页 section 下第一个 {@code semantic = annotation} 且 {@code data.kind} 为 kind 的子单元 id；没有时为空。
     *
     * @param kind 注释种类，如 insight
     */
    static String findAnnotation(Map<?, ?> units, String sectionId, String kind) {
        if (sectionId == null) {
            return null;
        }
        for (var child : childrenOf(units.get(sectionId))) {
            var unit = units.get(child);
            if (isAnnotation(unit) && kind.equals(dataOf(unit).get("kind"))) {
                return child;
            }
        }
        return null;
    }

    /** 配音单元 data 中「配音待更新」标记的键（AAF-145，12-20）：时间线改停顿后前端置 true，重新配音写入时移除。 */
    public static final String AUDIO_STALE = "audioStale";

    /** 本页配音待更新（{@code data.audioStale = true}）：数字人须先重新配音，导出仍用现有音频但提示。 */
    public static boolean audioStale(Map<?, ?> narrationData) {
        return narrationData != null && Boolean.TRUE.equals(narrationData.get(AUDIO_STALE));
    }

    public static Map<?, ?> dataOf(Object unit) {
        return unit instanceof Map<?, ?> map && map.get("data") instanceof Map<?, ?> data
                ? data
                : Map.of();
    }

    private static List<String> childrenOf(Object unit) {
        var children = new ArrayList<String>();
        if (unit instanceof Map<?, ?> map && map.get("children") instanceof List<?> list) {
            for (var child : list) {
                if (child instanceof String id) {
                    children.add(id);
                }
            }
        }
        return children;
    }

    /** 浅拷贝为 String 键的可变 Map。 */
    static LinkedHashMap<String, Object> copy(Map<?, ?> source) {
        var copy = new LinkedHashMap<String, Object>();
        source.forEach((key, value) -> copy.put(String.valueOf(key), value));
        return copy;
    }

    static String stringOf(Object value) {
        return value == null ? null : value.toString();
    }
}
