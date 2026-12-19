package com.xuejiai.aaf.module.sdoc.imports;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.UuidV7;

/**
 * 普通文档（{@code t-doc}，所有类型的兜底）的导入处理器：内容层为 {@code {blocks: [...]}}，与文档模板同形。
 *
 * <ul>
 *   <li>Markdown：封面为一个「# 标题 + 副标题」文本块，每页为一个「## 页标题 + 正文 + 配图」文本块（Markdown 写法）；
 *   <li>图片：一个文本块，内容为 Markdown 图片 {@code ![标题](/api/system/files/{id}/content)}（富文本视图只渲染 text / list / page 块）；
 *   <li>PDF：每页文字为一个文本块，没有文字的页跳过并记入报告。
 * </ul>
 *
 * 新建时按文件顺序依次排入；追加时接在目标文档已有块的末尾，原有块不变。
 */
@Component
public class DocumentImportHandler implements SdocImportHandler {

    static final String TARGET_TYPE = "t-doc";
    private static final List<String> VIEWS = List.of("rich-text", "text", "source");

    @Override
    public String targetType() {
        return TARGET_TYPE;
    }

    @Override
    public Set<String> formats() {
        return Set.of(MarkdownDeckReader.FORMAT, ImageDeckReader.FORMAT, PdfDeckReader.FORMAT);
    }

    @Override
    public SdocImportOutput create(SdocImportContext context) {
        var blocks = blocksOf(context);
        var meta = new LinkedHashMap<String, Object>();
        meta.put("title", context.titleOrFirst());
        meta.put("icon", "file-text");
        meta.put("summary", summaryOf(context));
        meta.put("tags", List.of());
        meta.put("views", VIEWS);
        meta.put("defaultView", "rich-text");
        var content = new LinkedHashMap<String, Object>();
        content.put("blocks", blocks);
        return new SdocImportOutput(meta, content, null, context.warnings());
    }

    @Override
    @SuppressWarnings("unchecked")
    public SdocImportOutput append(SdocImportContext context, Map<String, Object> target) {
        var content = new LinkedHashMap<String, Object>();
        if (target.get("content") instanceof Map<?, ?> existing) {
            existing.forEach((key, value) -> content.put(String.valueOf(key), value));
        }
        var blocks = new ArrayList<Object>();
        if (content.get("blocks") instanceof List<?> existing) {
            blocks.addAll(existing);
        }
        blocks.addAll(blocksOf(context));
        content.put("blocks", blocks);
        var layouts =
                target.get("layouts") instanceof Map<?, ?> map ? (Map<String, Object>) map : null;
        return new SdocImportOutput(target, content, layouts, context.warnings());
    }

    private static String summaryOf(SdocImportContext context) {
        var entries = context.entries();
        return entries.size() == 1
                ? "由 " + entries.getFirst().file().name() + " 导入"
                : "由 " + entries.size() + " 个文件导入";
    }

    /** 按文件顺序把每个 Deck 转为块。 */
    private static List<Map<String, Object>> blocksOf(SdocImportContext context) {
        var blocks = new ArrayList<Map<String, Object>>();
        var entries = context.entries();
        for (var i = 0; i < entries.size(); i++) {
            context.checkCancelled();
            var entry = entries.get(i);
            switch (entry.format()) {
                case MarkdownDeckReader.FORMAT -> markdownBlocks(entry.deck(), blocks);
                case ImageDeckReader.FORMAT -> imageBlocks(entry.deck(), blocks);
                case PdfDeckReader.FORMAT -> pdfBlocks(entry, blocks, context);
                default -> context.warn(entry.file().name() + "：普通文档不支持该格式，已跳过");
            }
            context.progress(i + 1, entries.size(), "组装 第 %d/%d 个文件".formatted(i + 1, entries.size()));
        }
        return blocks;
    }

    private static void markdownBlocks(Deck deck, List<Map<String, Object>> blocks) {
        var cover = deck.cover();
        if (cover != null && cover.title() != null && !cover.title().isBlank()) {
            var text = new StringBuilder("# ").append(cover.title());
            if (cover.subtitle() != null && !cover.subtitle().isBlank()) {
                text.append("\n\n").append(cover.subtitle());
            }
            blocks.add(textBlock(text.toString()));
        }
        for (var page : deck.pages()) {
            var parts = new ArrayList<String>();
            if (page.title() != null && !page.title().isBlank()) {
                parts.add("## " + page.title());
            }
            var paragraphs = new StringBuilder();
            for (var text : page.texts()) {
                if (text.level() != null) {
                    paragraphs.append("  ".repeat(Math.max(0, text.level() - 1))).append("- ");
                } else if (!paragraphs.isEmpty()) {
                    paragraphs.append('\n');
                }
                paragraphs.append(text.text()).append('\n');
            }
            if (!paragraphs.isEmpty()) {
                parts.add(paragraphs.toString().strip());
            }
            if (page.imageUrl() != null) {
                parts.add("![](" + page.imageUrl() + ")");
            }
            if (!parts.isEmpty()) {
                blocks.add(textBlock(String.join("\n\n", parts)));
            }
        }
    }

    private static void imageBlocks(Deck deck, List<Map<String, Object>> blocks) {
        for (var page : deck.pages()) {
            if (page.background() instanceof Deck.ImageBackground image) {
                // 富文本视图只渲染 text / list / page 块，图片写成 Markdown 图片，地址为平台文件的受控访问端点
                var alt = page.title() == null || page.title().isBlank() ? "图片" : page.title();
                blocks.add(
                        textBlock(
                                "![%s](/api/system/files/%d/content)"
                                        .formatted(alt.replace("]", ""), image.fileId())));
            }
        }
    }

    private static void pdfBlocks(
            SdocImportContext.Entry entry,
            List<Map<String, Object>> blocks,
            SdocImportContext context) {
        var deck = entry.deck();
        for (var page : deck.pages()) {
            var text =
                    String.join(
                            "\n\n", page.texts().stream().map(Deck.Text::text).toList());
            if (!text.isBlank()) {
                blocks.add(textBlock(text));
            }
        }
        if (!deck.textlessPages().isEmpty()) {
            context.warn(
                    "%s：%d 页没有可提取的文字（可能是扫描件），已跳过"
                            .formatted(entry.file().name(), deck.textlessPages().size()));
        }
    }

    private static Map<String, Object> textBlock(String text) {
        var block = new LinkedHashMap<String, Object>();
        block.put("kind", "text");
        block.put("id", UuidV7.next().toString());
        block.put("text", text);
        return block;
    }
}
