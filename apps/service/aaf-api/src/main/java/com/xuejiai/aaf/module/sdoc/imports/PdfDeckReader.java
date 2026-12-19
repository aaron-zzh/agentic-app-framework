package com.xuejiai.aaf.module.sdoc.imports;

import java.io.IOException;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * PDF 读取器（PDFBox 3）：一个 PDF（不超过 50 MB、100 页）→ 每页一页，背景为 PDF 原页，带文字与书签章节；页面仍由前端 pdf.js 渲染。
 *
 * <ul>
 *   <li>每页尺寸取裁剪框（PDF 点），页面旋转 90 / 270 度时宽高互换；
 *   <li>顶层书签按目标页转为章节，按页排序、同页去重；解析不了的书签跳过；
 *   <li>文字按内容流顺序合并：与上一行的垂直间距不超过行高 1.6 倍的接在一起，否则另起一段；两侧都不是中日韩文字时补空格；
 *   <li>没有可提取文字的页记入 {@link Deck#textlessPages()}（疑似扫描件）；
 *   <li>不渲染页面图片：播放时由前端 pdf.js 按平台文件直接画 PDF 页。
 * </ul>
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PdfDeckReader implements DeckReader {

    public static final String FORMAT = "pdf";
    static final long MAX_BYTES = 50L * 1024 * 1024;
    static final int MAX_PAGES = Deck.MAX_PAGES;

    private static final Pattern CJK = Pattern.compile("[\\u3000-\\u9fff\\uff00-\\uffef]");
    private static final Pattern EXTENSION = Pattern.compile("\\.pdf$", Pattern.CASE_INSENSITIVE);

    private final FileStoragePort fileStorage;

    @Override
    public String format() {
        return FORMAT;
    }

    @Override
    public boolean accepts(String name, String mime) {
        var lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".pdf") || "application/pdf".equalsIgnoreCase(mime);
    }

    @Override
    public long maxBytes() {
        return MAX_BYTES;
    }

    @Override
    public Deck read(ImportFile file, Progress progress) {
        if (file.size() > MAX_BYTES) {
            throw fail(file, "文件超过 50 MB");
        }
        progress.report(0, 1, "打开 " + file.name());
        byte[] bytes;
        try (var in = fileStorage.openByKey(file.key())) {
            bytes = in.readNBytes((int) MAX_BYTES + 1);
        } catch (IOException e) {
            throw fail(file, "无法读取文件");
        }
        if (bytes.length > MAX_BYTES) {
            throw fail(file, "文件超过 50 MB");
        }
        if (bytes.length < 5
                || !"%PDF-".equals(new String(bytes, 0, 5, StandardCharsets.ISO_8859_1))) {
            throw fail(file, "文件内容不是 PDF");
        }
        try (var document = open(file, bytes)) {
            var pageCount = document.getNumberOfPages();
            if (pageCount > MAX_PAGES) {
                throw fail(file, "页数超过 %d 页".formatted(MAX_PAGES));
            }
            if (pageCount == 0) {
                throw fail(file, "PDF 没有页面");
            }
            var pageSizes = new ArrayList<Deck.Size>(pageCount);
            for (var page : document.getPages()) {
                pageSizes.add(pageSize(page));
            }
            var chapters = readChapters(document);
            var pages = new ArrayList<Deck.Page>(pageCount);
            var textless = new ArrayList<Integer>();
            progress.report(0, pageCount, "读取 %s 第 0/%d 页".formatted(file.name(), pageCount));
            for (var n = 1; n <= pageCount; n++) {
                var texts = extractTexts(document, n);
                if (texts.isEmpty()) {
                    textless.add(n);
                }
                pages.add(
                        new Deck.Page(
                                null,
                                texts.stream().map(text -> new Deck.Text(text, null)).toList(),
                                new Deck.PdfPageBackground(n),
                                null));
                progress.report(
                        n, pageCount, "读取 %s 第 %d/%d 页".formatted(file.name(), n, pageCount));
            }
            var title = EXTENSION.matcher(file.name() == null ? "" : file.name()).replaceAll("");
            return new Deck(
                    title.isEmpty() ? "未命名演示" : title,
                    pageSizes.getFirst(),
                    new Deck.Pdf(file.fileId(), pageCount, pageSizes),
                    null,
                    pages,
                    chapters,
                    textless,
                    List.of());
        } catch (IOException e) {
            throw fail(file, "PDF 文件损坏或无法解析");
        }
    }

    private static PDDocument open(ImportFile file, byte[] bytes) {
        try {
            return Loader.loadPDF(bytes);
        } catch (InvalidPasswordException e) {
            throw fail(file, "PDF 已加密，无法导入");
        } catch (IOException | RuntimeException e) {
            log.debug("PDF 解析失败：{}", file.name(), e);
            throw fail(file, "PDF 文件损坏或无法解析");
        }
    }

    private static BusinessException fail(ImportFile file, String message) {
        return new BusinessException(GlobalErrorCode.BAD_REQUEST, file.name() + "：" + message);
    }

    /** 页面尺寸（PDF 点）：裁剪框，旋转 90 / 270 度时宽高互换。 */
    static Deck.Size pageSize(PDPage page) {
        var box = page.getCropBox();
        var rotation = ((page.getRotation() % 360) + 360) % 360;
        return rotation == 90 || rotation == 270
                ? new Deck.Size(box.getHeight(), box.getWidth())
                : new Deck.Size(box.getWidth(), box.getHeight());
    }

    /** 顶层书签按目标页号转为章节；按页排序，同页只留第一个。 */
    private static List<Deck.Chapter> readChapters(PDDocument document) {
        var outline = document.getDocumentCatalog().getDocumentOutline();
        if (outline == null) {
            return List.of();
        }
        var chapters = new ArrayList<Deck.Chapter>();
        try {
            for (var item : outline.children()) {
                try {
                    var target = item.findDestinationPage(document);
                    if (target == null) {
                        continue;
                    }
                    var index = document.getPages().indexOf(target);
                    if (index < 0) {
                        continue;
                    }
                    var title = item.getTitle() == null ? "" : item.getTitle().trim();
                    chapters.add(
                            new Deck.Chapter(
                                    title.isEmpty() ? "第 %d 页".formatted(index + 1) : title,
                                    index + 1));
                } catch (IOException | RuntimeException e) {
                    // 指向外部链接或已失效的书签不转章节
                }
            }
        } catch (RuntimeException e) {
            return List.of();
        }
        chapters.sort(Comparator.comparingInt(Deck.Chapter::page));
        var result = new ArrayList<Deck.Chapter>();
        for (var chapter : chapters) {
            if (result.isEmpty() || result.getLast().page() != chapter.page()) {
                result.add(chapter);
            }
        }
        return result;
    }

    /** 读一页的文字段落（第 n 页，从 1 开始）。 */
    private static List<String> extractTexts(PDDocument document, int n) throws IOException {
        var stripper = new ParagraphStripper();
        stripper.setStartPage(n);
        stripper.setEndPage(n);
        stripper.writeText(document, Writer.nullWriter());
        stripper.finish();
        return stripper.paragraphs;
    }

    /** 两段文字之间是否要补空格：两侧都不是中日韩文字、也都不是空格时补。 */
    static boolean needsSpace(String before, String after) {
        if (before.isEmpty() || after.isEmpty()) {
            return false;
        }
        var last = before.substring(before.length() - 1);
        var first = after.substring(0, 1);
        return !" ".equals(last)
                && !" ".equals(first)
                && !CJK.matcher(last).find()
                && !CJK.matcher(first).find();
    }

    /** 按位置合并文字段落：PDFTextStripper 按内容流顺序逐词回调，同一段（垂直间距不超过行高 1.6 倍）的词接在一起。 */
    private static final class ParagraphStripper extends PDFTextStripper {
        private final List<String> paragraphs = new ArrayList<>();
        private StringBuilder current;
        private float lastY;
        private float lineHeight;

        ParagraphStripper() throws IOException {
            super();
        }

        @Override
        protected void writeString(String text, List<TextPosition> positions) {
            if (text == null || text.isBlank() || positions == null || positions.isEmpty()) {
                return;
            }
            var first = positions.getFirst();
            var y = first.getYDirAdj();
            var height = Math.abs(first.getHeightDir());
            if (height <= 0) {
                height = 12;
            }
            if (current != null && Math.abs(y - lastY) <= lineHeight * 1.6f) {
                if (needsSpace(current.toString(), text)) {
                    current.append(' ');
                }
                current.append(text);
                lastY = y;
            } else {
                finish();
                current = new StringBuilder(text);
                lastY = y;
                lineHeight = height;
            }
        }

        void finish() {
            if (current != null) {
                var text = current.toString().trim();
                if (!text.isEmpty()) {
                    paragraphs.add(text);
                }
            }
            current = null;
        }
    }
}
