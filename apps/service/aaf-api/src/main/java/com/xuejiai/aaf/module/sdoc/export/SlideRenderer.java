package com.xuejiai.aaf.module.sdoc.export;

import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.font.LineBreakMeasurer;
import java.awt.font.TextAttribute;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.text.AttributedString;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import javax.imageio.ImageIO;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;

import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Frame;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;
import com.xuejiai.aaf.module.sdoc.media.PresentationPages;

import lombok.extern.slf4j.Slf4j;

/**
 * 把分页视图的一页画成输出尺寸的静图（AAF-144 #14407）：在设计坐标中绘制，整体按输出比例缩放。
 *
 * <ul>
 *   <li>背景：{@code color} 纯色；{@code image} 平台文件图片（{@code contain} / {@code cover}）；{@code pdf-page}
 *       用 PDFBox 渲染 PDF 单元的第 page 页（从 1 起），等比居中，四周黑边。
 *   <li>图层节点：{@code text} 画标题或正文（字号、颜色、对齐取 style，按字换行，超出 frame 截断）；{@code image} 等比放入 frame；{@code
 *       caption} 与 {@code avatar} 由字幕与数字人叠加处理，不画；其他组件（如雨窗、动效组件）跳过并记入报告。
 *   <li>动效（飞入、淡入、转场）不做，元素按最终状态静态呈现。
 * </ul>
 *
 * <p>素材只认平台文件（{@code source = sys.file}），由 {@link FileSource} 按权限读取；外部地址不下载，跳过并记入报告。PDF
 * 文档按文件缓存，任务结束 {@link #close()} 释放。
 */
@Slf4j
final class SlideRenderer implements AutoCloseable {

    /** 读取平台文件；不可读或无权使用时返回空。 */
    interface FileSource {
        byte[] bytes(String fileId);
    }

    private static final Pattern HEX_COLOR = Pattern.compile("^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$");
    private static final int DEFAULT_TEXT_SIZE = 40;
    private static final float LINE_HEIGHT = 1.35f;
    private static final Color LETTERBOX = Color.BLACK;

    private final Map<?, ?> units;
    private final Size design;
    private final Size output;
    private final double scale;
    private final FileSource files;
    private final Map<String, PDDocument> pdfs = new HashMap<>();
    private final Map<String, BufferedImage> images = new HashMap<>();

    SlideRenderer(Map<?, ?> units, Size design, Size output, FileSource files) {
        this.units = units;
        this.design = design;
        this.output = output;
        this.scale = (double) output.width() / design.width();
        this.files = files;
    }

    /**
     * 画一页。
     *
     * @param page 分页视图中的页
     * @param skipped 跳过的元素说明（追加）
     */
    BufferedImage render(Map<?, ?> page, List<String> skipped) {
        var canvas = new BufferedImage(output.width(), output.height(), BufferedImage.TYPE_INT_RGB);
        var g = canvas.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setRenderingHint(
                    RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.setColor(LETTERBOX);
            g.fillRect(0, 0, output.width(), output.height());
            g.scale(scale, scale);
            drawBackground(
                    g, page.get("background") instanceof Map<?, ?> bg ? bg : Map.of(), skipped);
            if (page.get("layers") instanceof List<?> layers) {
                for (var layer : layers) {
                    if (layer instanceof Map<?, ?> l && l.get("nodes") instanceof List<?> nodes) {
                        for (var node : nodes) {
                            if (node instanceof Map<?, ?> n) {
                                drawNode(g, n, skipped);
                            }
                        }
                    }
                }
            }
        } finally {
            g.dispose();
        }
        return canvas;
    }

    // ---------------------------------------------------------------- 背景

    private void drawBackground(Graphics2D g, Map<?, ?> background, List<String> skipped) {
        var kind = stringOf(background.get("kind"));
        switch (kind == null ? "" : kind) {
            case "color" -> {
                g.setColor(colorOf(stringOf(background.get("color")), Color.WHITE));
                g.fillRect(0, 0, design.width(), design.height());
            }
            case "image" -> {
                var image = imageOfUnit(stringOf(background.get("bind")), skipped, "背景图片");
                if (image != null) {
                    var full = new Frame(0, 0, design.width(), design.height());
                    drawFitted(g, image, full, "cover".equals(background.get("fit")));
                }
            }
            case "pdf-page" -> drawPdfPage(g, background, skipped);
            default -> skipped.add("背景" + (kind == null ? "" : "（" + kind + "）") + "暂不支持导出，已用黑色代替");
        }
    }

    private void drawPdfPage(Graphics2D g, Map<?, ?> background, List<String> skipped) {
        var fileId = assetFileId(units.get(stringOf(background.get("bind"))));
        var pageNo = background.get("page") instanceof Number n ? n.intValue() : 1;
        if (fileId == null) {
            skipped.add("PDF 背景找不到文件，已用黑色代替");
            return;
        }
        var document = pdf(fileId);
        if (document == null || pageNo < 1 || pageNo > document.getNumberOfPages()) {
            skipped.add("PDF 背景第 %d 页无法读取，已用黑色代替".formatted(pageNo));
            return;
        }
        var pdPage = document.getPage(pageNo - 1);
        var box = pdPage.getCropBox();
        var rotation = ((pdPage.getRotation() % 360) + 360) % 360;
        var pw = rotation == 90 || rotation == 270 ? box.getHeight() : box.getWidth();
        var ph = rotation == 90 || rotation == 270 ? box.getWidth() : box.getHeight();
        if (pw <= 0 || ph <= 0) {
            skipped.add("PDF 背景第 %d 页尺寸无效，已用黑色代替".formatted(pageNo));
            return;
        }
        // 按输出像素渲染，避免放大发虚
        var fit = Math.min(design.width() / pw, design.height() / ph);
        try {
            var image =
                    new PDFRenderer(document)
                            .renderImage(pageNo - 1, (float) (fit * scale), ImageType.RGB);
            var w = pw * fit;
            var h = ph * fit;
            g.drawImage(
                    image,
                    (int) Math.round((design.width() - w) / 2),
                    (int) Math.round((design.height() - h) / 2),
                    (int) Math.round(w),
                    (int) Math.round(h),
                    null);
        } catch (IOException | RuntimeException failure) {
            log.warn("PDF 页渲染失败 fileId={} page={}: {}", fileId, pageNo, failure.getMessage());
            skipped.add("PDF 背景第 %d 页渲染失败，已用黑色代替".formatted(pageNo));
        }
    }

    // ---------------------------------------------------------------- 节点

    private void drawNode(Graphics2D g, Map<?, ?> node, List<String> skipped) {
        var widget = stringOf(node.get("widget"));
        if ("caption".equals(widget) || "avatar".equals(widget)) {
            return;
        }
        var frame = ExportGeometry.frameOf(node.get("frame"));
        if (frame == null) {
            return;
        }
        var style = node.get("style") instanceof Map<?, ?> s ? s : Map.of();
        switch (widget == null ? "" : widget) {
            case "text" -> {
                var text = textOf(units.get(stringOf(node.get("bind"))));
                if (text != null && !text.isBlank()) {
                    drawText(g, text, frame, style);
                }
            }
            case "image" -> {
                var image = imageOfUnit(stringOf(node.get("bind")), skipped, "图片");
                if (image != null) {
                    drawFitted(g, image, frame, "cover".equals(style.get("fit")));
                }
            }
            default -> skipped.add("「" + widget + "」组件暂不支持导出，已跳过");
        }
    }

    private void drawText(Graphics2D g, String text, Frame frame, Map<?, ?> style) {
        var size =
                style.get("size") instanceof Number n && n.floatValue() > 0
                        ? n.floatValue()
                        : DEFAULT_TEXT_SIZE;
        var bold = "heading".equals(style.get("font"));
        var font = new Font(Font.SANS_SERIF, bold ? Font.BOLD : Font.PLAIN, 1).deriveFont(size);
        var align = stringOf(style.get("align"));
        g.setColor(colorOf(stringOf(style.get("color")), new Color(0x0f172a)));
        var oldClip = g.getClip();
        g.clipRect(frame.x(), frame.y(), frame.w(), frame.h());
        try {
            var frc = g.getFontRenderContext();
            var y = (float) frame.y();
            var bottom = frame.y() + frame.h();
            for (var paragraph : text.split("\n")) {
                if (paragraph.isBlank()) {
                    y += size * LINE_HEIGHT;
                    continue;
                }
                var attributed = new AttributedString(paragraph);
                attributed.addAttribute(TextAttribute.FONT, font);
                var measurer = new LineBreakMeasurer(attributed.getIterator(), frc);
                while (measurer.getPosition() < paragraph.length()) {
                    var layout = measurer.nextLayout(frame.w());
                    var lineHeight =
                            Math.max(
                                    size * LINE_HEIGHT,
                                    layout.getAscent() + layout.getDescent() + layout.getLeading());
                    if (y + layout.getAscent() > bottom) {
                        return;
                    }
                    var advance = layout.getAdvance();
                    var x =
                            switch (align == null ? "" : align) {
                                case "center" -> frame.x() + (frame.w() - advance) / 2;
                                case "right" -> frame.x() + frame.w() - advance;
                                default -> frame.x();
                            };
                    layout.draw(
                            g,
                            x,
                            y
                                    + layout.getAscent()
                                    + (lineHeight - layout.getAscent() - layout.getDescent()) / 2);
                    y += lineHeight;
                }
            }
        } finally {
            g.setClip(oldClip);
        }
    }

    /** 等比放入（contain）或铺满裁切（cover）。 */
    private static void drawFitted(Graphics2D g, BufferedImage image, Frame frame, boolean cover) {
        var iw = image.getWidth();
        var ih = image.getHeight();
        if (iw <= 0 || ih <= 0) {
            return;
        }
        var ratio =
                cover
                        ? Math.max((double) frame.w() / iw, (double) frame.h() / ih)
                        : Math.min((double) frame.w() / iw, (double) frame.h() / ih);
        var w = iw * ratio;
        var h = ih * ratio;
        var oldClip = g.getClip();
        g.clipRect(frame.x(), frame.y(), frame.w(), frame.h());
        try {
            g.drawImage(
                    image,
                    (int) Math.round(frame.x() + (frame.w() - w) / 2),
                    (int) Math.round(frame.y() + (frame.h() - h) / 2),
                    (int) Math.round(w),
                    (int) Math.round(h),
                    null);
        } finally {
            g.setClip(oldClip);
        }
    }

    // ---------------------------------------------------------------- 素材

    private BufferedImage imageOfUnit(String unitId, List<String> skipped, String what) {
        var unit = units.get(unitId);
        var asset =
                PresentationPages.dataOf(unit).get("asset") instanceof Map<?, ?> a ? a : Map.of();
        if (!"sys.file".equals(asset.get("source"))) {
            skipped.add(what + (asset.isEmpty() ? "找不到素材" : "为外部地址，导出不下载") + "，已跳过");
            return null;
        }
        var fileId = stringOf(asset.get("id"));
        if (images.containsKey(fileId)) {
            return images.get(fileId);
        }
        BufferedImage image = null;
        var bytes = files.bytes(fileId);
        if (bytes != null) {
            try {
                image = ImageIO.read(new ByteArrayInputStream(bytes));
            } catch (IOException | RuntimeException unreadable) {
                log.warn("图片解码失败 fileId={}: {}", fileId, unreadable.getMessage());
            }
        }
        if (image == null) {
            skipped.add(what + "无法读取或格式不支持（如 WebP），已跳过");
        }
        images.put(fileId, image);
        return image;
    }

    private PDDocument pdf(String fileId) {
        if (pdfs.containsKey(fileId)) {
            return pdfs.get(fileId);
        }
        PDDocument document = null;
        var bytes = files.bytes(fileId);
        if (bytes != null) {
            try {
                document = Loader.loadPDF(bytes);
            } catch (IOException | RuntimeException unreadable) {
                log.warn("PDF 打开失败 fileId={}: {}", fileId, unreadable.getMessage());
            }
        }
        pdfs.put(fileId, document);
        return document;
    }

    /** 单元素材的平台文件 id；不是平台文件时为空。 */
    private static String assetFileId(Object unit) {
        if (PresentationPages.dataOf(unit).get("asset") instanceof Map<?, ?> asset
                && "sys.file".equals(asset.get("source"))
                && asset.get("id") != null) {
            return asset.get("id").toString();
        }
        return null;
    }

    /** 标题（data.text）或正文（data.paragraphs[].text，逐段换行）。 */
    static String textOf(Object unit) {
        var data = PresentationPages.dataOf(unit);
        if (data.get("text") instanceof String text) {
            return text.strip();
        }
        if (data.get("paragraphs") instanceof List<?> paragraphs) {
            var lines = new ArrayList<String>();
            for (var paragraph : paragraphs) {
                if (paragraph instanceof Map<?, ?> p && p.get("text") instanceof String text) {
                    lines.add(text.strip());
                }
            }
            return String.join("\n", lines);
        }
        return null;
    }

    /** {@code #rgb} / {@code #rrggbb}；无效时为默认色。 */
    static Color colorOf(String value, Color fallback) {
        if (value == null || !HEX_COLOR.matcher(value.trim()).matches()) {
            return fallback;
        }
        var hex = value.trim().substring(1);
        if (hex.length() == 3) {
            hex =
                    ""
                            + hex.charAt(0)
                            + hex.charAt(0)
                            + hex.charAt(1)
                            + hex.charAt(1)
                            + hex.charAt(2)
                            + hex.charAt(2);
        }
        return new Color(Integer.parseInt(hex, 16));
    }

    private static String stringOf(Object value) {
        return value == null ? null : value.toString();
    }

    @Override
    public void close() {
        for (var document : pdfs.values()) {
            if (document != null) {
                try {
                    document.close();
                } catch (IOException ignored) {
                    // 关闭失败不影响结果
                }
            }
        }
        pdfs.clear();
        images.clear();
    }
}
