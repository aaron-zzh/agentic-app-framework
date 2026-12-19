package com.xuejiai.aaf.module.sdoc.imports;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 演示版式：移植前端 {@code features/sdoc/data/presentation.ts} 中组装导入用到的部分（设计尺寸、封面、PDF 页、图片页、标题页、字幕层与数字人轨道），
 * 结构与前端逐字段一致。
 */
final class PresentationLayouts {

    static final Design DESIGN_16_9 = new Design(1920, 1080);
    static final Design DESIGN_9_16 = new Design(1080, 1920);

    /** 封面雨窗背后的景：站内图片（同源，WebGL 可读）。 */
    private static final String COVER_SCENE = "/assets/images/cover/cover-3.webp";

    private PresentationLayouts() {}

    /** 设计尺寸。 */
    record Design(int width, int height) {
        boolean portrait() {
            return height > width;
        }

        Map<String, Object> toMap() {
            return obj("width", width, "height", height);
        }

        static Design of(Object value) {
            if (value instanceof Map<?, ?> map
                    && map.get("width") instanceof Number w
                    && map.get("height") instanceof Number h
                    && w.intValue() > 0
                    && h.intValue() > 0) {
                return new Design(w.intValue(), h.intValue());
            }
            return DESIGN_16_9;
        }
    }

    /** 按第一页尺寸取设计尺寸：横页宽 1920、竖页宽 1080；跟随 PDF 时高按页面比例算，取偶数（视频编码要求），限 320～3840。 */
    static Design designFor(Deck.Size pageSize, String ratio) {
        var tall = pageSize.height() > pageSize.width();
        if (!SdocImportContext.RATIO_PDF.equals(ratio)) {
            return tall ? DESIGN_9_16 : DESIGN_16_9;
        }
        var width = tall ? 1080 : 1920;
        var height = (int) Math.round(width * pageSize.height() / pageSize.width() / 2) * 2;
        return new Design(width, Math.min(Math.max(height, 320), 3840));
    }

    /** 字幕位置：贴近页面底边。 */
    private static Map<String, Object> captionFrame(Design design) {
        return design.portrait()
                ? frame(60, design.height() - 280, design.width() - 120, 220)
                : frame(160, design.height() - 180, design.width() - 320, 150);
    }

    /** 数字人默认位置：右下角圆形，在字幕上方。 */
    private static Map<String, Object> avatarFrame(Design design) {
        return design.portrait()
                ? frame(design.width() - 320, design.height() - 580, 260, 260)
                : frame(design.width() - 340, design.height() - 520, 280, 280);
    }

    private static Map<String, Object> fade() {
        return obj("preset", "fade", "durationMs", 400);
    }

    /** 版式「封面」：雨窗背景，标题飞入，副标题延迟淡入；固定停留 4 秒。 */
    static Map<String, Object> coverPage(String id, String title, String subtitle, Design design) {
        var tall = design.portrait();
        var background =
                obj(
                        "id",
                        id + "-l0",
                        "name",
                        "背景",
                        "nodes",
                        List.of(
                                obj(
                                        "id",
                                        id + "-rain",
                                        "widget",
                                        "rain-glass",
                                        "frame",
                                        frame(0, 0, design.width(), design.height()),
                                        "props",
                                        obj("src", COVER_SCENE, "rain", 0.6, "fog", "#14181b"))));
        var titleNode =
                obj(
                        "id",
                        id + "-title",
                        "widget",
                        "text",
                        "bind",
                        title,
                        "frame",
                        tall ? frame(80, 720, 920, 260) : frame(160, 380, 1600, 180),
                        "style",
                        obj(
                                "font", "heading",
                                "size", tall ? 96 : 104,
                                "color", "#ffffff",
                                "align", "center"),
                        "motion",
                        obj(
                                "enter",
                                obj(
                                        "preset",
                                        "fly-in",
                                        "start",
                                        0,
                                        "durationMs",
                                        700,
                                        "params",
                                        obj("direction", "up"))));
        var subtitleNode =
                obj(
                        "id",
                        id + "-subtitle",
                        "widget",
                        "text",
                        "bind",
                        subtitle,
                        "frame",
                        tall ? frame(80, 1000, 920, 200) : frame(260, 600, 1400, 140),
                        "style",
                        obj("size", tall ? 44 : 48, "color", "#cbd5e1", "align", "center"),
                        "motion",
                        obj("enter", obj("preset", "fade-in", "start", 400, "durationMs", 600)));
        return obj(
                "id", id,
                "background", obj("kind", "color", "color", "#0f172a"),
                "duration", obj("mode", "manual", "ms", 4000),
                "transition", fade(),
                "layers",
                        List.of(
                                background,
                                obj(
                                        "id",
                                        id + "-l1",
                                        "name",
                                        "标题",
                                        "nodes",
                                        List.of(titleNode, subtitleNode))));
    }

    private static Map<String, Object> captionLayer(
            String pageId, String narration, Design design) {
        return obj(
                "id",
                pageId + "-caption",
                "name",
                "字幕",
                "nodes",
                List.of(
                        obj(
                                "id",
                                pageId + "-cap",
                                "widget",
                                "caption",
                                "bind",
                                narration,
                                "frame",
                                captionFrame(design))));
    }

    /** 版式「PDF 页」加字幕层：背景是 PDF 的第 page 页；按讲稿时长。 */
    static Map<String, Object> pdfPageWithCaption(
            String id, String pdf, String narration, String source, int page, Design design) {
        return obj(
                "id", id,
                "source", source,
                "background", obj("kind", "pdf-page", "bind", pdf, "page", page),
                "duration", obj("mode", "narration"),
                "narration", narration,
                "transition", fade(),
                "layers", List.of(captionLayer(id, narration, design)));
    }

    /** 版式「图片页」：背景是一张导入的图片（等比放入），加字幕；按讲稿时长。 */
    static Map<String, Object> imagePageWithCaption(
            String id, String image, String narration, String source, Design design) {
        return obj(
                "id", id,
                "source", source,
                "background", obj("kind", "image", "bind", image, "fit", "contain"),
                "duration", obj("mode", "narration"),
                "narration", narration,
                "transition", fade(),
                "layers", List.of(captionLayer(id, narration, design)));
    }

    /** 版式「标题页」：上方标题飞入，正文淡入；有配图时左图右文；按讲稿时长。 */
    static Map<String, Object> titledPage(
            String id,
            String title,
            String text,
            String image,
            String narration,
            String source,
            Design design) {
        var tall = design.portrait();
        var w = design.width();
        var nodes = new ArrayList<Object>();
        nodes.add(
                obj(
                        "id",
                        id + "-title",
                        "widget",
                        "text",
                        "bind",
                        title,
                        "frame",
                        tall ? frame(80, 120, w - 160, 200) : frame(120, 80, w - 240, 140),
                        "style",
                        obj("font", "heading", "size", tall ? 64 : 72, "color", "#0f172a"),
                        "motion",
                        obj(
                                "enter",
                                obj(
                                        "preset",
                                        "fly-in",
                                        "start",
                                        0,
                                        "durationMs",
                                        600,
                                        "params",
                                        obj("direction", "up")))));
        if (image != null) {
            nodes.add(
                    obj(
                            "id",
                            id + "-image",
                            "widget",
                            "image",
                            "bind",
                            image,
                            "frame",
                            tall ? frame(80, 360, w - 160, 620) : frame(120, 260, 760, 560),
                            "style",
                            obj("radius", 24),
                            "motion",
                            obj(
                                    "enter",
                                    obj("preset", "zoom-in", "start", 200, "durationMs", 600))));
        }
        if (text != null) {
            Map<String, Object> textFrame;
            if (tall) {
                textFrame =
                        frame(80, image != null ? 1020 : 360, w - 160, image != null ? 560 : 1220);
            } else if (image != null) {
                textFrame = frame(940, 260, w - 1060, 600);
            } else {
                textFrame = frame(120, 260, w - 240, 600);
            }
            nodes.add(
                    obj(
                            "id",
                            id + "-text",
                            "widget",
                            "text",
                            "bind",
                            text,
                            "frame",
                            textFrame,
                            "style",
                            obj("size", 40, "color", "#1e293b"),
                            "motion",
                            obj(
                                    "enter",
                                    obj("preset", "fade-in", "start", 300, "durationMs", 600))));
        }
        return obj(
                "id", id,
                "source", source,
                "background", obj("kind", "color", "color", "#ffffff"),
                "duration", obj("mode", "narration"),
                "narration", narration,
                "transition", fade(),
                "layers",
                        List.of(
                                obj("id", id + "-l1", "name", "内容", "nodes", nodes),
                                captionLayer(id, narration, design)));
    }

    /** 视图级轨道：数字人。 */
    static Map<String, Object> avatarTrack(Design design) {
        return obj(
                "id", "track-avatar",
                "name", "数字人",
                "nodes",
                        List.of(
                                obj(
                                        "id",
                                        "avatar",
                                        "widget",
                                        "avatar",
                                        "props",
                                        obj("shape", "circle"),
                                        "frame",
                                        avatarFrame(design))));
    }

    private static Map<String, Object> frame(int x, int y, int w, int h) {
        return obj("x", x, "y", y, "w", w, "h", h);
    }

    /** 按键值对构造有序 Map；值为空的键省略（同前端 JSON 序列化时省略 undefined）。 */
    static Map<String, Object> obj(Object... keyValues) {
        var map = new LinkedHashMap<String, Object>();
        for (var i = 0; i + 1 < keyValues.length; i += 2) {
            if (keyValues[i + 1] != null) {
                map.put((String) keyValues[i], keyValues[i + 1]);
            }
        }
        return map;
    }
}
