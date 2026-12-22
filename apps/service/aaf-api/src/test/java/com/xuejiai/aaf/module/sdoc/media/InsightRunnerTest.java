package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.module.sdoc.media.InsightRunner.Insight;
import com.xuejiai.aaf.module.sdoc.media.InsightRunner.Term;

/** AI 解读本页的纯逻辑单元测试：技能输出解析与校正、解读注释的插入与替换（AAF-145 #14506）。 */
class InsightRunnerTest {

    private static final Instant NOW = Instant.parse("2026-12-20T08:00:00Z");

    @Test
    @DisplayName("Given 带代码块标记的技能输出 When 解析 Then 取出摘要、要点与术语")
    void should_parse_insight_when_output_wrapped() {
        // 调用
        var insight =
                InsightRunner.parseInsight(
                        "```json\n{\"summary\":\"讲供需关系\",\"points\":[\"价格\",3,\"需求\"],"
                                + "\"terms\":[{\"term\":\"弹性\",\"explain\":\"变化的敏感程度\"},\"坏项\"]}\n```");

        // 断言
        assertThat(insight.summary()).isEqualTo("讲供需关系");
        assertThat(insight.points()).containsExactly("价格", "需求");
        assertThat(insight.terms()).containsExactly(new Term("弹性", "变化的敏感程度"));
    }

    @Test
    @DisplayName("Given 缺字段或非 JSON 的输出 When 解析 Then 缺的字段为空，非 JSON 为空解读")
    void should_default_missing_fields_when_parse() {
        // 调用
        var partial = InsightRunner.parseInsight("{\"summary\":\"只有摘要\"}");

        // 断言
        assertThat(partial).isEqualTo(new Insight("只有摘要", List.of(), List.of()));
        assertThat(InsightRunner.parseInsight("抱歉，我无法完成")).isEqualTo(Insight.EMPTY);
        assertThat(InsightRunner.parseInsight(null)).isEqualTo(Insight.EMPTY);
        assertThat(InsightRunner.parseInsight(null).isEmpty()).isTrue();
    }

    @Test
    @DisplayName("Given 超长与超量的解读 When 校正 Then 按字数与条数截断，丢空项与重复术语")
    void should_limit_insight_when_clean() {
        // 准备参数
        var raw =
                new Insight(
                        "  " + "摘".repeat(130) + "  ",
                        List.of(" 一 ", "", "二", "三", "四", "五", "六", "点".repeat(40)),
                        List.of(
                                new Term("", "没有术语"),
                                new Term("GDP", "解".repeat(50)),
                                new Term("GDP", "重复"),
                                new Term("CPI", null),
                                new Term("A", "a"),
                                new Term("B", "b"),
                                new Term("C", "c"),
                                new Term("D", "d")));

        // 调用
        var insight = InsightRunner.clean(raw);

        // 断言
        assertThat(insight.summary()).hasSize(InsightRunner.MAX_SUMMARY);
        assertThat(insight.points()).containsExactly("一", "二", "三", "四", "五");
        assertThat(insight.terms()).hasSize(InsightRunner.MAX_TERMS);
        assertThat(insight.terms().get(0).term()).isEqualTo("GDP");
        assertThat(insight.terms().get(0).explain()).hasSize(InsightRunner.MAX_EXPLAIN);
        assertThat(insight.terms().get(1)).isEqualTo(new Term("CPI", ""));
        assertThat(insight.terms()).extracting(Term::term).doesNotContain("D");
    }

    @Test
    @DisplayName("Given 页 section 没有解读注释 When 写入解读 Then 新建注释单元并追加到 children 末尾")
    void should_append_annotation_when_absent() {
        // 准备参数
        var units = units(List.of("n1"));
        var warnings = new ArrayList<String>();
        var insight = new Insight("摘要", List.of("要点"), List.of(new Term("术语", "解释")));

        // 调用
        var result =
                SdocMediaWriter.upsertChild(
                        units,
                        "s1",
                        InsightRunner.upsert(insight, "h1", false, "第 1 页", warnings, NOW));

        // 断言
        assertThat(result).isEqualTo(SdocMediaWriter.ChildResult.APPENDED);
        assertThat(children(units, "s1")).containsExactly("n1", "s1-annotation");
        var unit = (Map<?, ?>) units.get("s1-annotation");
        assertThat(unit.get("semantic")).isEqualTo("annotation");
        assertThat(unit.get("children")).isEqualTo(List.of());
        var data = (Map<?, ?>) unit.get("data");
        assertThat(data.get("kind")).isEqualTo("insight");
        assertThat(data.get("source")).isEqualTo("ai");
        assertThat(data.get("inputHash")).isEqualTo("h1");
        assertThat(data.get("summary")).isEqualTo("摘要");
        assertThat(data.get("points")).isEqualTo(List.of("要点"));
        assertThat(data.get("terms")).isEqualTo(List.of(Map.of("term", "术语", "explain", "解释")));
        assertThat(data.get("generatedAt")).isEqualTo(NOW.toString());
        assertThat(warnings).isEmpty();
    }

    @Test
    @DisplayName("Given 页 section 已有 AI 解读 When 写入解读 Then 替换已有注释的 data，不新增单元")
    void should_replace_annotation_when_present() {
        // 准备参数
        var units = units(List.of("n1", "a1"));
        units.put("a1", annotation("a1", "ai", "old"));
        var warnings = new ArrayList<String>();

        // 调用
        var result =
                SdocMediaWriter.upsertChild(
                        units,
                        "s1",
                        InsightRunner.upsert(
                                new Insight("新摘要", List.of(), List.of()),
                                "h2",
                                false,
                                "第 1 页",
                                warnings,
                                NOW));

        // 断言
        assertThat(result).isEqualTo(SdocMediaWriter.ChildResult.REPLACED);
        assertThat(children(units, "s1")).containsExactly("n1", "a1");
        var data = (Map<?, ?>) ((Map<?, ?>) units.get("a1")).get("data");
        assertThat(data.get("summary")).isEqualTo("新摘要");
        assertThat(data.get("inputHash")).isEqualTo("h2");
        assertThat(units).doesNotContainKey("s1-annotation");
    }

    @Test
    @DisplayName("Given 已有解读被人工修改 When 非 force 写入 Then 不覆盖并记入报告；force 时覆盖")
    void should_skip_manual_annotation_unless_forced() {
        // 准备参数
        var units = units(List.of("a1"));
        units.put("a1", annotation("a1", "manual", "old"));
        var warnings = new ArrayList<String>();
        var insight = new Insight("AI 摘要", List.of(), List.of());

        // 调用
        var skipped =
                SdocMediaWriter.upsertChild(
                        units,
                        "s1",
                        InsightRunner.upsert(insight, "h3", false, "第 1 页", warnings, NOW));

        // 断言
        assertThat(skipped).isEqualTo(SdocMediaWriter.ChildResult.UNCHANGED);
        assertThat(((Map<?, ?>) ((Map<?, ?>) units.get("a1")).get("data")).get("summary"))
                .isEqualTo("老师写的");
        assertThat(warnings).hasSize(1);
        assertThat(warnings.get(0)).contains("第 1 页").contains("人工修改");

        // 调用
        var forced =
                SdocMediaWriter.upsertChild(
                        units,
                        "s1",
                        InsightRunner.upsert(insight, "h3", true, "第 1 页", warnings, NOW));

        // 断言
        assertThat(forced).isEqualTo(SdocMediaWriter.ChildResult.REPLACED);
        var data = (Map<?, ?>) ((Map<?, ?>) units.get("a1")).get("data");
        assertThat(data.get("summary")).isEqualTo("AI 摘要");
        assertThat(data.get("source")).isEqualTo("ai");
    }

    @Test
    @DisplayName("Given 页 section 已被删除 When 写入解读 Then 返回 MISSING，不改单元表")
    void should_return_missing_when_section_deleted() {
        // 准备参数
        var units = new LinkedHashMap<String, Object>();

        // 调用
        var result =
                SdocMediaWriter.upsertChild(
                        units,
                        "s1",
                        InsightRunner.upsert(
                                new Insight("摘要", List.of(), List.of()),
                                "h",
                                false,
                                "第 1 页",
                                new ArrayList<>(),
                                NOW));

        // 断言
        assertThat(result).isEqualTo(SdocMediaWriter.ChildResult.MISSING);
        assertThat(units).isEmpty();
    }

    @Test
    @DisplayName("Given 讲稿或课程设定变化 When 计算输入哈希 Then 哈希随之变化，相同输入哈希不变")
    void should_change_hash_when_inputs_change() {
        // 准备参数
        var page =
                new PresentationPages.Page(
                        0, "p1", "s1", "n1", "标题", "正文", Map.of("transcript", "讲稿"));
        var other =
                new PresentationPages.Page(
                        0, "p1", "s1", "n1", "标题", "正文", Map.of("transcript", "改过的讲稿"));

        // 调用 + 断言
        var hash = InsightRunner.inputHash(page, "", null, 1);
        assertThat(InsightRunner.inputHash(page, "", null, 1)).isEqualTo(hash);
        assertThat(InsightRunner.inputHash(other, "", null, 1)).isNotEqualTo(hash);
        assertThat(InsightRunner.inputHash(page, "课程设定", null, 1)).isNotEqualTo(hash);
        assertThat(InsightRunner.inputHash(page, "", Map.of("goal", "目标"), 1)).isNotEqualTo(hash);
        assertThat(InsightRunner.inputHash(page, "", null, 2)).isNotEqualTo(hash);
    }

    /** 单元表：页 section s1（子单元为 children）与配音单元 n1。 */
    private static Map<String, Object> units(List<String> children) {
        var units = new LinkedHashMap<String, Object>();
        units.put(
                "s1",
                Map.of(
                        "id",
                        "s1",
                        "semantic",
                        "section",
                        "data",
                        Map.of("title", "标题"),
                        "children",
                        children));
        units.put(
                "n1",
                Map.of(
                        "id",
                        "n1",
                        "semantic",
                        "narration",
                        "data",
                        Map.of("transcript", "讲稿"),
                        "children",
                        List.of()));
        return units;
    }

    private static Map<String, Object> annotation(String id, String source, String hash) {
        var data = new LinkedHashMap<String, Object>();
        data.put("kind", "insight");
        data.put("source", source);
        data.put("inputHash", hash);
        data.put("summary", "manual".equals(source) ? "老师写的" : "旧摘要");
        data.put("points", List.of());
        data.put("terms", List.of());
        return Map.of("id", id, "semantic", "annotation", "data", data, "children", List.of());
    }

    private static List<String> children(Map<String, Object> units, String id) {
        return ((List<?>) ((Map<?, ?>) units.get(id)).get("children"))
                .stream()
                .map(String::valueOf)
                .toList();
    }
}
