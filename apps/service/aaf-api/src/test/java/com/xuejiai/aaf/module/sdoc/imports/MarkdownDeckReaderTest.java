package com.xuejiai.aaf.module.sdoc.imports;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class MarkdownDeckReaderTest {

    @Test
    @DisplayName("Given 一级标题与首段 When 解析 Then 作封面且二级标题分页")
    void should_build_cover_and_pages_when_headings_present() {
        // 准备参数
        var source =
                """
                # 课程标题
                副标题段落

                ## 第一节
                正文 **粗体** 与 [链接](http://a.b)
                - 列表一
                  - 子项

                ## 第二节
                ### 小标题
                """;

        // 调用
        var deck = MarkdownDeckReader.parseMarkdown(source, "文件名");

        // 断言
        assertThat(deck.title()).isEqualTo("课程标题");
        assertThat(deck.cover().subtitle()).isEqualTo("副标题段落");
        assertThat(deck.pages()).hasSize(2);
        var first = deck.pages().get(0);
        assertThat(first.title()).isEqualTo("第一节");
        assertThat(first.texts())
                .containsExactly(
                        new Deck.Text("正文 粗体 与 链接", null),
                        new Deck.Text("列表一", 1),
                        new Deck.Text("子项", 2));
        assertThat(deck.pages().get(1).texts()).containsExactly(new Deck.Text("小标题", null));
    }

    @Test
    @DisplayName("Given 没有一级标题且有网络与相对图片 When 解析 Then 用文件名作封面并记录跳过")
    void should_use_fallback_and_report_skipped_images() {
        // 调用
        var deck =
                MarkdownDeckReader.parseMarkdown(
                        "开头段落\n![a](https://x.y/a.png)\n![b](./b.png)\n", "文件名");

        // 断言
        assertThat(deck.title()).isEqualTo("文件名");
        assertThat(deck.cover().title()).isEqualTo("文件名");
        assertThat(deck.pages()).hasSize(1);
        assertThat(deck.pages().get(0).title()).isEqualTo("概述");
        assertThat(deck.pages().get(0).imageUrl()).isEqualTo("https://x.y/a.png");
        assertThat(deck.warnings()).anyMatch(w -> w.contains("1 张相对路径"));
    }

    @Test
    @DisplayName("Given 代码块 When 解析 Then 按原样作正文")
    void should_keep_fence_lines_as_text() {
        // 调用
        var deck = MarkdownDeckReader.parseMarkdown("## 代码\n```\nint a = 1;  \n```\n", "f");

        // 断言
        assertThat(deck.pages().get(0).texts()).containsExactly(new Deck.Text("int a = 1;", null));
    }

    @Test
    @DisplayName("Given 超过 100 个二级标题 When 解析 Then 截断并记入报告")
    void should_truncate_when_more_than_max_pages() {
        // 准备参数
        var source =
                IntStream.rangeClosed(1, 105)
                        .mapToObj(i -> "## 第" + i + "页")
                        .collect(Collectors.joining("\n"));

        // 调用
        var deck = MarkdownDeckReader.parseMarkdown(source, "f");

        // 断言
        assertThat(deck.pages()).hasSize(Deck.MAX_PAGES);
        assertThat(deck.warnings()).anyMatch(w -> w.contains("只导入前 100 页"));
    }
}
