package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.module.sdoc.media.OutlineRunner.Chapter;
import com.xuejiai.aaf.module.sdoc.media.OutlineRunner.Outline;
import com.xuejiai.aaf.module.sdoc.media.OutlineRunner.PageOutline;

/** 课件大纲的纯逻辑单元测试：技能输出解析、校正、分批拼接、输入哈希与讲稿上下文。 */
class OutlineRunnerTest {

    @Test
    @DisplayName("Given 带代码块标记的技能输出 When 解析 Then 取出章节与每页")
    void should_parse_outline_when_output_wrapped() {
        // 调用
        var outline =
                OutlineRunner.parseOutline(
                        "```json\n{\"chapters\":[{\"title\":\"引言\",\"pages\":[0,1]}],"
                                + "\"pages\":[{\"index\":0,\"goal\":\"引出主题\",\"points\":[\"效率\"],\"seconds\":35.4},"
                                + "{\"goal\":\"缺页序\"}]}\n```");

        // 断言
        assertThat(outline.chapters()).containsExactly(new Chapter("引言", List.of(0, 1)));
        assertThat(outline.pages()).containsExactly(new PageOutline(0, "引出主题", List.of("效率"), 35));
    }

    @Test
    @DisplayName("Given 非 JSON 的输出 When 解析 Then 返回空大纲")
    void should_return_empty_when_output_invalid() {
        assertThat(OutlineRunner.parseOutline("抱歉，我无法完成")).isEqualTo(Outline.EMPTY);
        assertThat(OutlineRunner.parseOutline(null)).isEqualTo(Outline.EMPTY);
    }

    @Test
    @DisplayName("Given 缺页与不存在的页序 When 校正 Then 丢弃未知页序，缺的页补空目标并入最后一章")
    void should_fill_missing_pages_and_drop_unknown_when_clean() {
        // 准备参数
        var raw =
                new Outline(
                        List.of(new Chapter("引言", List.of(0, 9)), new Chapter("方法", List.of(1, 0))),
                        List.of(
                                new PageOutline(0, "引出主题", List.of("效率"), 30),
                                new PageOutline(9, "不存在", List.of(), 30),
                                new PageOutline(0, "重复的页", List.of(), 30)));
        var warnings = new ArrayList<String>();

        // 调用
        var outline = OutlineRunner.clean(raw, List.of(0, 1, 2), 40, warnings);

        // 断言
        assertThat(outline.pages())
                .containsExactly(
                        new PageOutline(0, "引出主题", List.of("效率"), 30),
                        new PageOutline(1, "", List.of(), 40),
                        new PageOutline(2, "", List.of(), 40));
        assertThat(outline.chapters())
                .containsExactly(new Chapter("引言", List.of(0)), new Chapter("方法", List.of(1, 2)));
        assertThat(warnings).hasSize(3);
        assertThat(warnings.get(0)).contains("9");
        assertThat(warnings.get(1)).contains("2、3");
        assertThat(warnings.get(2)).contains("3");
    }

    @Test
    @DisplayName("Given 没有章节的输出 When 校正 Then 全部页归入未命名章节")
    void should_create_chapter_when_no_chapters() {
        // 调用
        var outline =
                OutlineRunner.clean(
                        new Outline(List.of(), List.of(new PageOutline(5, "目标", List.of(), 20))),
                        List.of(5, 6),
                        40,
                        new ArrayList<>());

        // 断言
        assertThat(outline.chapters())
                .containsExactly(new Chapter(OutlineRunner.UNTITLED_CHAPTER, List.of(5, 6)));
    }

    @Test
    @DisplayName("Given 过长或过短的时长、过长的目标与要点 When 校正 Then 时长限定在 5～600 秒，文本截断")
    void should_clamp_seconds_and_limit_text_when_clean() {
        // 准备参数
        var longGoal = "目".repeat(50);
        var raw =
                new Outline(
                        List.of(new Chapter("  章  ", List.of(0, 1, 2))),
                        List.of(
                                new PageOutline(
                                        0,
                                        longGoal,
                                        List.of("一二三四五六七八九十十一十二十三", " ", "b", "c", "d", "e"),
                                        1),
                                new PageOutline(1, "g", List.of(), 9999),
                                new PageOutline(2, "g", List.of(), null)));

        // 调用
        var outline = OutlineRunner.clean(raw, List.of(0, 1, 2), 3, new ArrayList<>());

        // 断言
        var first = outline.pages().get(0);
        assertThat(first.goal()).hasSize(OutlineRunner.MAX_GOAL);
        assertThat(first.points()).containsExactly("一二三四五六七八九十十一", "b", "c", "d");
        assertThat(first.seconds()).isEqualTo(OutlineRunner.MIN_SECONDS);
        assertThat(outline.pages().get(1).seconds()).isEqualTo(OutlineRunner.MAX_SECONDS);
        assertThat(outline.pages().get(2).seconds()).isEqualTo(OutlineRunner.MIN_SECONDS);
        assertThat(outline.chapters().getFirst().title()).isEqualTo("章");
    }

    @Test
    @DisplayName("Given 下一批第一章与上一批最后一章同名 When 拼接 Then 合并为一章")
    void should_merge_chapter_when_title_continues() {
        // 准备参数
        var previous =
                new Outline(
                        List.of(new Chapter("引言", List.of(0)), new Chapter("方法", List.of(1))),
                        List.of(
                                new PageOutline(0, "a", List.of(), 30),
                                new PageOutline(1, "b", List.of(), 30)));
        var next =
                new Outline(
                        List.of(new Chapter("方法", List.of(2)), new Chapter("总结", List.of(3))),
                        List.of(
                                new PageOutline(2, "c", List.of(), 30),
                                new PageOutline(3, "d", List.of(), 30)));

        // 调用
        var merged = OutlineRunner.merge(previous, next);

        // 断言
        assertThat(merged.chapters())
                .containsExactly(
                        new Chapter("引言", List.of(0)),
                        new Chapter("方法", List.of(1, 2)),
                        new Chapter("总结", List.of(3)));
        assertThat(merged.pages()).extracting(PageOutline::index).containsExactly(0, 1, 2, 3);
    }

    @Test
    @DisplayName("Given 下一批第一章标题不同 When 拼接 Then 保留为新章")
    void should_keep_chapters_when_title_differs() {
        // 准备参数
        var previous =
                new Outline(
                        List.of(new Chapter("引言", List.of(0))),
                        List.of(new PageOutline(0, "a", List.of(), 30)));
        var next =
                new Outline(
                        List.of(new Chapter("方法", List.of(1))),
                        List.of(new PageOutline(1, "b", List.of(), 30)));

        // 调用 + 断言
        assertThat(OutlineRunner.merge(Outline.EMPTY, previous)).isEqualTo(previous);
        assertThat(OutlineRunner.merge(previous, next).chapters())
                .containsExactly(new Chapter("引言", List.of(0)), new Chapter("方法", List.of(1)));
    }

    @Test
    @DisplayName("Given 页文字、课程设定、技能版本或附加要求变化 When 计算输入哈希 Then 哈希随之变化")
    void should_change_hash_when_input_changes() {
        // 准备参数
        var pages = List.of(page(0, "封面", "智能体"), page(1, "定义", "感知与行动"));
        var base = OutlineRunner.inputHash(pages, "课程设定：受众：初中生。", 1, "");

        // 调用 + 断言
        assertThat(OutlineRunner.inputHash(pages, "课程设定：受众：初中生。", 1, "")).isEqualTo(base);
        assertThat(
                        OutlineRunner.inputHash(
                                List.of(page(0, "封面", "智能体"), page(1, "定义", "感知与决策")),
                                "课程设定：受众：初中生。",
                                1,
                                ""))
                .isNotEqualTo(base);
        assertThat(OutlineRunner.inputHash(pages, "课程设定：受众：大学生。", 1, "")).isNotEqualTo(base);
        assertThat(OutlineRunner.inputHash(pages, "课程设定：受众：初中生。", 2, "")).isNotEqualTo(base);
        assertThat(OutlineRunner.inputHash(pages, "课程设定：受众：初中生。", 1, "更简短")).isNotEqualTo(base);
        assertThat(OutlineRunner.inputHash(pages.subList(0, 1), "课程设定：受众：初中生。", 1, ""))
                .isNotEqualTo(base);
    }

    @Test
    @DisplayName("Given 内容根有大纲 When 取讲稿上下文 Then 每页带章节标题、目标、要点与时长")
    void should_read_page_contexts_when_root_has_outline() {
        // 准备参数
        var outline = new LinkedHashMap<String, Object>();
        outline.put("status", "approved");
        outline.put("chapters", List.of(Map.of("title", "引言", "pages", List.of(0, 1))));
        outline.put(
                "pages",
                List.of(
                        Map.of("index", 0, "goal", "引出主题", "points", List.of("效率"), "seconds", 35),
                        Map.of("index", 1, "goal", "", "points", List.of(), "seconds", 0)));
        var snapshot =
                Map.<String, Object>of(
                        "content",
                        Map.of(
                                "root",
                                "r",
                                "units",
                                Map.of(
                                        "r",
                                        Map.of(
                                                "id",
                                                "r",
                                                "semantic",
                                                "section",
                                                "data",
                                                Map.of("outline", outline)))));

        // 调用
        var contexts = OutlineRunner.pageContexts(snapshot);

        // 断言
        assertThat(contexts.get(0))
                .containsExactly(
                        Map.entry("chapter", "引言"),
                        Map.entry("goal", "引出主题"),
                        Map.entry("points", List.of("效率")),
                        Map.entry("seconds", 35));
        assertThat(contexts.get(1)).containsExactly(Map.entry("chapter", "引言"));
        assertThat(OutlineRunner.pageContexts(Map.of())).isEmpty();
    }

    private static PresentationPages.Page page(int index, String title, String text) {
        return new PresentationPages.Page(
                index, "p" + index, "s" + index, "n" + index, title, text, Map.of());
    }
}
