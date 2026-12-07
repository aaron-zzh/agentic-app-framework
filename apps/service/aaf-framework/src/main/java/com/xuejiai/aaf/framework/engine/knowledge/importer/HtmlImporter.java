package com.xuejiai.aaf.framework.engine.knowledge.importer;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Map;
import java.util.Set;

import org.jsoup.Jsoup;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;

/**
 * HTML 文档导入器，基于 Jsoup。
 *
 * <p>AAF-114 #11410 加固：解析后总字符数超过 {@link DocumentImportLimits#maxCharacters()} 拒绝返回结果。 Jsoup 默认不解析外部
 * DTD、不发起网络请求（未调用 {@code Jsoup.connect()}），不额外增加 XXE 防护。
 */
@Component
@RequiredArgsConstructor
public class HtmlImporter implements DocumentImporter {

    private static final Set<String> HEADING_TAGS = Set.of("h1", "h2", "h3", "h4", "h5", "h6");

    private final DocumentImportLimits limits;

    @Override
    public Set<String> supportedTypes() {
        return Set.of("html", "htm");
    }

    @Override
    public ImportResult importDocument(InputStream input, String filename) throws IOException {
        var html = new String(input.readAllBytes(), StandardCharsets.UTF_8);
        var doc = Jsoup.parse(html);
        var body = doc.body();

        var sections = new ArrayList<DocumentSection>();
        var currentText = new StringBuilder();
        int currentLevel = 0;

        for (var child : body.children()) {
            var tag = child.tagName().toLowerCase();
            if (HEADING_TAGS.contains(tag)) {
                // 保存前一段
                if (!currentText.isEmpty()) {
                    sections.add(
                            new DocumentSection(
                                    currentText.toString().strip(), currentLevel, Map.of()));
                    currentText.setLength(0);
                }
                currentLevel = Integer.parseInt(tag.substring(1));
                currentText.append(child.text());
            } else {
                var text = child.text();
                if (!text.isBlank()) {
                    // 块之间保留空行，章节大纲按首行取标题、按空行保留段落边界
                    if (!currentText.isEmpty()) currentText.append("\n\n");
                    currentText.append(text);
                }
            }
        }
        if (!currentText.isEmpty()) {
            sections.add(
                    new DocumentSection(currentText.toString().strip(), currentLevel, Map.of()));
        }

        // 提取标题
        var titleEl = doc.selectFirst("title");
        var title = (titleEl != null && !titleEl.text().isBlank()) ? titleEl.text() : filename;

        long totalChars = sections.stream().mapToLong(s -> s.content().length()).sum();
        if (totalChars > limits.maxCharacters()) {
            throw new IOException("HTML 内容总字符数超过安全限制: " + filename);
        }
        return new ImportResult(sections, title, totalChars, null);
    }
}
