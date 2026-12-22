package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 演示分页读取的单元测试：页文字不含讲稿与注释（AAF-145 #14506）。 */
class PresentationPagesTest {

    @Test
    @DisplayName("Given 页 section 下有文字、配音与 AI 解读注释 When 读取页 Then 页文字只含页上文字，解读可按种类找到")
    void should_exclude_annotation_when_collect_page_text() {
        // 准备参数
        var units = new LinkedHashMap<String, Object>();
        units.put(
                "s1",
                Map.of(
                        "id",
                        "s1",
                        "semantic",
                        "section",
                        "data",
                        Map.of("title", "第一页"),
                        "children",
                        List.of("t1", "n1", "a1")));
        units.put(
                "t1",
                Map.of(
                        "id",
                        "t1",
                        "semantic",
                        "heading",
                        "data",
                        Map.of("text", "供需关系", "level", 1)));
        units.put(
                "n1",
                Map.of("id", "n1", "semantic", "narration", "data", Map.of("transcript", "讲稿内容")));
        units.put(
                "a1",
                Map.of(
                        "id",
                        "a1",
                        "semantic",
                        "annotation",
                        "data",
                        Map.of(
                                "kind",
                                "insight",
                                "summary",
                                "解读摘要",
                                "text",
                                "注释里的文字",
                                "paragraphs",
                                List.of(Map.of("text", "注释段落")))));
        var snapshot =
                Map.<String, Object>of(
                        "content",
                        Map.of("root", "s1", "units", units),
                        "layouts",
                        Map.of(
                                "paged",
                                Map.of("pages", List.of(Map.of("id", "p1", "source", "s1")))));

        // 调用
        var pages = PresentationPages.read(snapshot);

        // 断言
        assertThat(pages).hasSize(1);
        assertThat(pages.get(0).text()).isEqualTo("供需关系");
        assertThat(pages.get(0).narrationId()).isEqualTo("n1");
        assertThat(PresentationPages.findAnnotation(units, "s1", "insight")).isEqualTo("a1");
        assertThat(PresentationPages.findAnnotation(units, "s1", "other")).isNull();
    }
}
