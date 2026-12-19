package com.xuejiai.aaf.module.sdoc.imports;

import java.util.List;

/**
 * 导入读取器的中间结构：与格式无关的页、背景、文字、章节、封面与警告（AAF-143 design.md「处理器扩展点」）。
 *
 * <p>导入的中间结构，与格式无关；文件引用平台文件 id。
 *
 * @param title 标题（文件名去扩展名，或 Markdown 一级标题）
 * @param firstSize 决定舞台方向与比例的尺寸（第一页或第一张图）；没有时为空，组装时用 16:9
 * @param pdf PDF 原文件（页背景为 PDF 页时）；其他格式为空
 * @param cover 封面（Markdown 的一级标题与其后第一段）；没有时为空
 * @param pages 页
 * @param chapters 章节：标题与起始页（pages 的序号，从 1 开始）
 * @param textlessPages 没有可提取文字的页（PDF 疑似扫描件），从 1 开始
 * @param warnings 导入报告：跳过或截断的内容
 */
public record Deck(
        String title,
        Size firstSize,
        Pdf pdf,
        Cover cover,
        List<Page> pages,
        List<Chapter> chapters,
        List<Integer> textlessPages,
        List<String> warnings) {

    /** 一次导入最多 100 页（与前端分页视图上限一致）。 */
    public static final int MAX_PAGES = 100;

    public Deck {
        pages = pages == null ? List.of() : List.copyOf(pages);
        chapters = chapters == null ? List.of() : List.copyOf(chapters);
        textlessPages = textlessPages == null ? List.of() : List.copyOf(textlessPages);
        warnings = warnings == null ? List.of() : List.copyOf(warnings);
    }

    /** 尺寸（PDF 点或图片像素）。 */
    public record Size(double width, double height) {}

    /**
     * PDF 原文件。
     *
     * @param fileId 平台文件 id
     * @param pageCount 页数
     * @param pageSizes 每页尺寸（已按旋转换算）
     */
    public record Pdf(Long fileId, int pageCount, List<Size> pageSizes) {
        public Pdf {
            pageSizes = pageSizes == null ? List.of() : List.copyOf(pageSizes);
        }
    }

    /** 封面。 */
    public record Cover(String title, String subtitle) {}

    /** 正文段落；level 为列表层级，非列表为空。 */
    public record Text(String text, Integer level) {}

    /** 章节：标题与起始页（从 1 开始）。 */
    public record Chapter(String title, int page) {}

    /**
     * 一页。
     *
     * @param title 页标题（Markdown 的二级标题）
     * @param texts 正文段落
     * @param background 页背景；没有时为空
     * @param imageUrl 配图：外部图片地址（Markdown 中的网络图片）
     */
    public record Page(String title, List<Text> texts, Background background, String imageUrl) {
        public Page {
            texts = texts == null ? List.of() : List.copyOf(texts);
        }
    }

    /** 页背景：PDF 的第几页，或一张导入的图片。 */
    public sealed interface Background permits PdfPageBackground, ImageBackground {}

    /** PDF 的第几页（从 1 开始）。 */
    public record PdfPageBackground(int page) implements Background {}

    /** 一张导入的图片：平台文件 id 与像素尺寸。 */
    public record ImageBackground(Long fileId, int width, int height) implements Background {}
}
