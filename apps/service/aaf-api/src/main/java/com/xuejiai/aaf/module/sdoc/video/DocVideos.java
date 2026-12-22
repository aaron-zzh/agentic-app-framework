package com.xuejiai.aaf.module.sdoc.video;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocVO;

/**
 * 视频视图的纯逻辑（AAF-148 #14801）：从快照找视频单元、读导出结果的页起点、选系列容器。
 *
 * <p>视频单元：内容层中 {@code data.asset} 为视频素材（{@code hint.mediaType = video}，或 {@code hint.mime} / {@code
 * hint.mimeType} 为 {@code video/*}）的单元，按内容顺序（从 {@code content.root} 沿 children 深度优先；没有 root
 * 时按单元表顺序）。 配音单元与数字人单元（{@code semantic = narration / avatar}）及其下级不算：数字人口型片段不是独立视频。
 *
 * <p>素材来源：{@code sys.file} 给 fileId 与受控地址 {@code /api/system/files/{id}/content}；{@code url} 与
 * {@code static} 直接给地址；其他来源（如浏览器本地 local）后端给不出地址，跳过。
 */
public final class DocVideos {

    /** 平台文件的受控访问地址（与导出结果 url 一致）。 */
    static final String FILE_URL = "/api/system/files/%s/content";

    /** 优先作为系列容器的类型名：课程在前，文件夹其次。 */
    static final List<String> CONTAINER_TYPES = List.of("课程", "文件夹");

    private static final int MAX_DEPTH = 32;

    private DocVideos() {}

    /**
     * 内容里的一个视频。
     *
     * @param unitId 单元 id
     * @param title 标题：单元 data 的 title / caption / alt，素材 hint.name，都没有时为「视频 N」
     * @param fileId 平台文件 id；外部地址时为空
     * @param url 播放地址
     * @param durationMs 时长（素材 hint.durationMs）；未知时为空
     */
    public record ContentVideo(
            String unitId, String title, String fileId, String url, Long durationMs) {}

    /** 成片中一页的起点。 */
    public record PageStart(int index, long startMs) {}

    /** 快照内容层中的视频单元，按内容顺序。 */
    public static List<ContentVideo> contentVideos(Map<?, ?> snapshot) {
        var units = unitsOf(snapshot);
        var order = new ArrayList<String>();
        var root =
                snapshot != null && snapshot.get("content") instanceof Map<?, ?> content
                        ? content.get("root")
                        : null;
        if (root instanceof String rootId && units.containsKey(rootId)) {
            walk(units, rootId, order, new HashSet<>(), 0);
        } else {
            units.forEach(
                    (id, unit) -> {
                        if (!skipped(unit)) {
                            order.add(String.valueOf(id));
                        }
                    });
        }
        var videos = new ArrayList<ContentVideo>();
        for (var id : order) {
            toVideo(id, units.get(id), videos.size() + 1).ifPresent(videos::add);
        }
        return videos;
    }

    /** 快照中是否有视频单元。 */
    public static boolean hasContentVideo(Map<?, ?> snapshot) {
        return !contentVideos(snapshot).isEmpty();
    }

    /** 导出结果的 {@code pages}；没有或格式不对的项跳过（AAF-148 之前导出的结果没有该键，返回空列表）。 */
    public static List<PageStart> pagesOf(Object pages) {
        var result = new ArrayList<PageStart>();
        if (pages instanceof List<?> list) {
            for (var item : list) {
                if (item instanceof Map<?, ?> page
                        && page.get("index") instanceof Number index
                        && page.get("startMs") instanceof Number start) {
                    result.add(new PageStart(index.intValue(), start.longValue()));
                }
            }
        }
        return result;
    }

    /**
     * 选系列容器：包含本文档的文档中，类型名为「课程」的优先，其次「文件夹」，再次种类为空间（space）的，都没有时取第一个；没有包含它的文档时为空。
     *
     * @param parents 包含本文档且本人可读的文档（按 {@code SdocDocService#parents} 的顺序）
     */
    public static Optional<SdocDocVO> chooseContainer(List<SdocDocVO> parents) {
        if (parents == null || parents.isEmpty()) {
            return Optional.empty();
        }
        for (var type : CONTAINER_TYPES) {
            var found = parents.stream().filter(p -> type.equals(p.typeName())).findFirst();
            if (found.isPresent()) {
                return found;
            }
        }
        return parents.stream()
                .filter(p -> "space".equals(p.kind()))
                .findFirst()
                .or(() -> Optional.of(parents.getFirst()));
    }

    /**
     * 系列条目：保持包含顺序，标出本文档与有视频的文档。
     *
     * @param children 容器包含且本人可读的文档，按包含顺序
     * @param selfUid 本文档 uid
     * @param withVideo 有视频（成片或内容视频单元）的文档 uid
     */
    public static List<SeriesEntry> seriesItems(
            List<SdocDocVO> children, String selfUid, Set<String> withVideo) {
        return children.stream()
                .map(
                        doc ->
                                new SeriesEntry(
                                        doc,
                                        withVideo.contains(doc.uid()),
                                        doc.uid().equals(selfUid)))
                .toList();
    }

    /** 系列中的一份文档及其标记。 */
    public record SeriesEntry(SdocDocVO doc, boolean hasVideo, boolean current) {}

    // ---------------------------------------------------------------- 内部

    private static void walk(
            Map<?, ?> units, String id, List<String> order, Set<String> seen, int depth) {
        if (depth > MAX_DEPTH || !seen.add(id)) {
            return;
        }
        var unit = units.get(id);
        if (unit == null || skipped(unit)) {
            return;
        }
        order.add(id);
        if (unit instanceof Map<?, ?> map && map.get("children") instanceof List<?> children) {
            for (var child : children) {
                if (child instanceof String childId) {
                    walk(units, childId, order, seen, depth + 1);
                }
            }
        }
    }

    /** 配音与数字人单元（含下级）不算视频。 */
    private static boolean skipped(Object unit) {
        return unit instanceof Map<?, ?> map
                && ("narration".equals(map.get("semantic"))
                        || "avatar".equals(map.get("semantic")));
    }

    private static Optional<ContentVideo> toVideo(String id, Object unit, int ordinal) {
        var data = mapOf(unit instanceof Map<?, ?> map ? map.get("data") : null);
        var asset = mapOf(data.get("asset"));
        var hint = mapOf(asset.get("hint"));
        if (asset.get("id") == null || !isVideo(hint)) {
            return Optional.empty();
        }
        var assetId = asset.get("id").toString();
        String fileId = null;
        String url;
        switch (String.valueOf(asset.get("source"))) {
            case "sys.file" -> {
                fileId = assetId;
                url = FILE_URL.formatted(assetId);
            }
            case "url", "static" -> url = assetId;
            default -> {
                return Optional.empty();
            }
        }
        var duration =
                hint.get("durationMs") instanceof Number number && number.longValue() > 0
                        ? number.longValue()
                        : null;
        return Optional.of(
                new ContentVideo(id, titleOf(data, hint, ordinal), fileId, url, duration));
    }

    private static boolean isVideo(Map<?, ?> hint) {
        if ("video".equals(hint.get("mediaType"))) {
            return true;
        }
        var mime = hint.get("mime") != null ? hint.get("mime") : hint.get("mimeType");
        return mime instanceof String text && text.toLowerCase(Locale.ROOT).startsWith("video/");
    }

    private static String titleOf(Map<?, ?> data, Map<?, ?> hint, int ordinal) {
        var candidates =
                Arrays.asList(
                        data.get("title"), data.get("caption"), data.get("alt"), hint.get("name"));
        for (var value : candidates) {
            if (value instanceof String text && !text.isBlank()) {
                return text.strip();
            }
        }
        return "视频 " + ordinal;
    }

    private static Map<?, ?> unitsOf(Map<?, ?> snapshot) {
        return snapshot != null
                        && snapshot.get("content") instanceof Map<?, ?> content
                        && content.get("units") instanceof Map<?, ?> units
                ? units
                : Map.of();
    }

    private static Map<?, ?> mapOf(Object value) {
        return value instanceof Map<?, ?> map ? map : Map.of();
    }
}
