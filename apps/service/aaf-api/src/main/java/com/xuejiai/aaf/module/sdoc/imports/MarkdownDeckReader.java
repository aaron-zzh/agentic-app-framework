package com.xuejiai.aaf.module.sdoc.imports;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;

/**
 * Markdown 读取器：一个 .md 文件（不超过 1 MB）→ 封面 + 按二级标题分页。
 *
 * <ul>
 *   <li>第一个一级标题与其后第一段作封面；没有一级标题时用文件名作封面标题；
 *   <li>每个二级标题开一页，标题作页标题，其下的段落、列表与三级以下标题作正文；第一个二级标题之前的正文归入「概述」页；
 *   <li>页内第一张网络图片（http/https）作配图；相对路径的图片跳过并记入导入报告；
 *   <li>行内格式（粗体、斜体、代码、链接）只保留文字；代码块按原样作正文；
 *   <li>超过 100 页时截断并记入报告。
 * </ul>
 *
 * 不依赖 Markdown 解析库：按行识别标题、列表、图片与段落，与前端行为一致。
 */
@Component
@RequiredArgsConstructor
public class MarkdownDeckReader implements DeckReader {

    public static final String FORMAT = "markdown";
    static final long MAX_BYTES = 1024L * 1024;

    private static final Pattern IMAGE =
            Pattern.compile("!\\[[^\\]]*\\]\\(\\s*<?([^)\\s>]+)>?(?:\\s+\"[^\"]*\")?\\s*\\)");
    private static final Pattern HEADING = Pattern.compile("^(#{1,6})\\s+(.*?)\\s*#*\\s*$");
    private static final Pattern LIST_ITEM = Pattern.compile("^(\\s*)(?:[-*+]|\\d+[.)])\\s+(.*)$");
    private static final Pattern FENCE = Pattern.compile("^\\s*(```|~~~)");
    private static final Pattern LINK = Pattern.compile("\\[([^\\]]*)\\]\\([^)]*\\)");
    private static final Pattern STRONG = Pattern.compile("(\\*\\*|__)(.+?)\\1");
    private static final Pattern EMPHASIS = Pattern.compile("(\\*|_)(.+?)\\1");
    private static final Pattern CODE = Pattern.compile("`([^`]*)`");
    private static final Pattern TAG = Pattern.compile("<[^>]+>");
    private static final Pattern HTTP = Pattern.compile("^https?://", Pattern.CASE_INSENSITIVE);
    private static final Pattern EXTENSION =
            Pattern.compile("\\.(md|markdown)$", Pattern.CASE_INSENSITIVE);

    private final FileStoragePort fileStorage;

    @Override
    public String format() {
        return FORMAT;
    }

    @Override
    public boolean accepts(String name, String mime) {
        var lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".md")
                || lower.endsWith(".markdown")
                || "text/markdown".equalsIgnoreCase(mime);
    }

    @Override
    public long maxBytes() {
        return MAX_BYTES;
    }

    @Override
    public Deck read(ImportFile file, Progress progress) {
        if (file.size() > MAX_BYTES) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, file.name() + " 超过 1 MB");
        }
        progress.report(0, 1, "读取 " + file.name());
        String text;
        try (var in = fileStorage.openByKey(file.key())) {
            var bytes = in.readNBytes((int) MAX_BYTES + 1);
            if (bytes.length > MAX_BYTES) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, file.name() + " 超过 1 MB");
            }
            text = new String(bytes, StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "无法读取 " + file.name());
        }
        if (text.startsWith("\uFEFF")) {
            text = text.substring(1);
        }
        var fallback = EXTENSION.matcher(file.name() == null ? "" : file.name()).replaceAll("");
        var deck = parseMarkdown(text, fallback.isEmpty() ? "未命名演示" : fallback);
        if (deck.pages().isEmpty() && (deck.cover() == null || deck.cover().subtitle().isEmpty())) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, file.name() + " 里没有可生成页面的内容");
        }
        progress.report(1, 1, "读取 " + file.name());
        return deck;
    }

    /** 行内格式只保留文字。 */
    static String plain(String text) {
        var out = IMAGE.matcher(text).replaceAll("");
        out = LINK.matcher(out).replaceAll("$1");
        out = STRONG.matcher(out).replaceAll("$2");
        out = EMPHASIS.matcher(out).replaceAll("$2");
        out = CODE.matcher(out).replaceAll("$1");
        out = TAG.matcher(out).replaceAll("");
        return out.trim();
    }

    /** 解析 Markdown 为 Deck；fallbackTitle 在没有一级标题时作标题。 */
    public static Deck parseMarkdown(String source, String fallbackTitle) {
        return new Parser(fallbackTitle).parse(source);
    }

    /** 解析过程中可变的一页。 */
    private static final class PageBuilder {
        private final String title;
        private final List<Deck.Text> texts = new ArrayList<>();
        private String imageUrl;

        PageBuilder(String title) {
            this.title = title;
        }

        Deck.Page build() {
            return new Deck.Page(title, texts, null, imageUrl);
        }

        boolean nonEmpty() {
            return !texts.isEmpty() || imageUrl != null || (title != null && !title.isEmpty());
        }
    }

    /** 按行解析的状态机，逐行对应前端 parseMarkdown。 */
    private static final class Parser {
        private final String fallbackTitle;
        private final List<String> warnings = new ArrayList<>();
        private final List<PageBuilder> pages = new ArrayList<>();
        private String coverTitle;
        private String coverSubtitle;
        private boolean coverNeedsSubtitle;
        private PageBuilder current;
        private final List<String> paragraph = new ArrayList<>();
        private int skippedImages;

        Parser(String fallbackTitle) {
            this.fallbackTitle = fallbackTitle;
        }

        private PageBuilder page() {
            if (current == null) {
                current = new PageBuilder("概述");
                pages.add(current);
            }
            return current;
        }

        private void flush() {
            var text = plain(String.join(" ", paragraph));
            paragraph.clear();
            if (text.isEmpty()) {
                return;
            }
            if (coverNeedsSubtitle && coverTitle != null && current == null) {
                coverSubtitle = text;
                coverNeedsSubtitle = false;
                return;
            }
            page().texts.add(new Deck.Text(text, null));
        }

        private void collectImages(String line) {
            var matcher = IMAGE.matcher(line);
            while (matcher.find()) {
                var url = matcher.group(1) == null ? "" : matcher.group(1);
                if (HTTP.matcher(url).find()) {
                    var target = page();
                    if (target.imageUrl == null) {
                        target.imageUrl = url;
                    }
                } else {
                    skippedImages += 1;
                }
            }
        }

        Deck parse(String source) {
            var inFence = false;
            for (var raw : source.replaceAll("\r\n?", "\n").split("\n", -1)) {
                if (FENCE.matcher(raw).find()) {
                    flush();
                    inFence = !inFence;
                    continue;
                }
                if (inFence) {
                    if (!raw.isBlank()) {
                        page().texts.add(new Deck.Text(raw.stripTrailing(), null));
                    }
                    continue;
                }
                var heading = HEADING.matcher(raw);
                if (heading.find()) {
                    flush();
                    var level = heading.group(1).length();
                    var text = plain(heading.group(2) == null ? "" : heading.group(2));
                    if (level == 1 && coverTitle == null && pages.isEmpty()) {
                        coverTitle = text.isEmpty() ? fallbackTitle : text;
                        coverSubtitle = "";
                        coverNeedsSubtitle = true;
                    } else if (level <= 2) {
                        coverNeedsSubtitle = false;
                        current = new PageBuilder(text);
                        pages.add(current);
                    } else if (!text.isEmpty()) {
                        page().texts.add(new Deck.Text(text, null));
                    }
                    continue;
                }
                collectImages(raw);
                var item = LIST_ITEM.matcher(raw);
                if (item.find()) {
                    flush();
                    coverNeedsSubtitle = false;
                    var text = plain(item.group(2) == null ? "" : item.group(2));
                    if (!text.isEmpty()) {
                        var indent = item.group(1) == null ? 0 : item.group(1).length();
                        page().texts.add(new Deck.Text(text, indent / 2 + 1));
                    }
                    continue;
                }
                if (raw.isBlank()) {
                    flush();
                    continue;
                }
                paragraph.add(raw.trim());
            }
            flush();

            var nonEmpty = pages.stream().filter(PageBuilder::nonEmpty).toList();
            if (nonEmpty.size() > Deck.MAX_PAGES) {
                warnings.add("超过 %d 页，只导入前 %d 页".formatted(Deck.MAX_PAGES, Deck.MAX_PAGES));
            }
            if (skippedImages > 0) {
                warnings.add("跳过了 %d 张相对路径的图片（只支持网络图片地址）".formatted(skippedImages));
            }
            var kept =
                    nonEmpty.stream().limit(Deck.MAX_PAGES).map(PageBuilder::build).toList();
            var cover =
                    coverTitle == null
                            ? new Deck.Cover(fallbackTitle, "")
                            : new Deck.Cover(coverTitle, coverSubtitle);
            var title = coverTitle == null || coverTitle.isEmpty() ? fallbackTitle : coverTitle;
            return new Deck(title, null, null, cover, kept, List.of(), List.of(), warnings);
        }
    }
}
