package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 审核门控单元测试（#14417，12-20 修订）：门控只看任务输入 reviewedOnly，与有无课程设定无关；开启时只保留通过的页；改稿后不算通过；force 不绕过。 */
class ReviewGateTest {

    /** 已通过（绑定 approvedText 的哈希）的配音单元 data。 */
    private static Map<String, Object> approvedNarration(String transcript, String approvedText) {
        var data = new LinkedHashMap<String, Object>();
        data.put("transcript", transcript);
        data.put(
                "review",
                Map.of(
                        "status",
                        "approved",
                        "transcriptHash",
                        NarrationText.transcriptHash(approvedText)));
        return data;
    }

    private static Map<String, Object> pendingNarration(String transcript) {
        var data = new LinkedHashMap<String, Object>();
        data.put("transcript", transcript);
        data.put("review", Map.of("status", "pending"));
        return data;
    }

    /** 两页演示：第 1 页 narration 为 first，第 2 页为 second；course 为空时不写课程设定。 */
    private static Map<String, Object> snapshot(
            Map<String, Object> course, Map<String, Object> first, Map<String, Object> second) {
        var rootData = new LinkedHashMap<String, Object>();
        rootData.put("title", "课");
        if (course != null) {
            rootData.put("course", course);
        }
        var units = new LinkedHashMap<String, Object>();
        units.put(
                "r",
                Map.of("id", "r", "semantic", "section", "data", rootData, "children", List.of()));
        units.put("n1", Map.of("id", "n1", "semantic", "narration", "data", first));
        units.put("n2", Map.of("id", "n2", "semantic", "narration", "data", second));
        return Map.of(
                "content",
                Map.of("root", "r", "units", units),
                "layouts",
                Map.of(
                        "paged",
                        Map.of(
                                "pages",
                                List.of(
                                        Map.of("id", "p1", "narration", "n1"),
                                        Map.of("id", "p2", "narration", "n2")))));
    }

    @Test
    @DisplayName("Given 设了课程设定但未带 reviewedOnly When 门控 Then 不开启门控、所选页全部保留")
    void should_keep_all_pages_when_not_reviewed_only() {
        // 准备参数
        var snapshot =
                snapshot(Map.of("audience", "初中生"), pendingNarration("一。"), pendingNarration("二。"));

        // 调用
        var gated = ReviewState.gate(PresentationPages.read(snapshot), false);

        // 断言
        assertThat(gated.gated()).isFalse();
        assertThat(gated.kept()).hasSize(2);
        assertThat(gated.unreviewed()).isEmpty();
    }

    @Test
    @DisplayName("Given 没有课程设定、第 1 页已通过第 2 页待审核 When reviewedOnly 门控 Then 只保留第 1 页，第 2 页记入未审核")
    void should_keep_only_approved_pages_when_reviewed_only() {
        // 准备参数
        var snapshot = snapshot(null, approvedNarration("一。", "一。"), pendingNarration("二。"));

        // 调用
        var gated = ReviewState.gate(PresentationPages.read(snapshot), true);

        // 断言
        assertThat(gated.gated()).isTrue();
        assertThat(gated.kept()).extracting(PresentationPages.Page::index).containsExactly(0);
        assertThat(gated.unreviewed()).containsExactly(Map.of("page", 1, "label", "第 2 页"));
    }

    @Test
    @DisplayName("Given 通过后讲稿被改 When reviewedOnly 门控 Then 该页不算通过、被排除")
    void should_exclude_page_when_transcript_edited_after_approval() {
        // 准备参数
        var snapshot =
                snapshot(null, approvedNarration("改过的一。", "一。"), approvedNarration("二。", "二。"));

        // 调用
        var gated = ReviewState.gate(PresentationPages.read(snapshot), true);

        // 断言
        assertThat(gated.kept()).extracting(PresentationPages.Page::index).containsExactly(1);
        assertThat(gated.unreviewed()).extracting(entry -> entry.get("page")).containsExactly(0);
    }

    @Test
    @DisplayName("Given reviewedOnly 且 force 提交未通过的页 When 取要处理的页 Then 仍被跳过，报告说明都未通过并列出未审核")
    void should_not_bypass_gate_when_force() {
        // 准备参数
        var snapshot = snapshot(null, pendingNarration("一。"), approvedNarration("二。", "二。"));
        Map<String, Object> input =
                Map.of("pages", List.of(0), "force", Boolean.TRUE, "reviewedOnly", Boolean.TRUE);
        var warnings = new ArrayList<String>();

        // 调用
        var gated = SdocMediaWriter.reviewedPages(snapshot, input, warnings);
        var report = SdocMediaWriter.report(warnings, gated);

        // 断言
        assertThat(gated.kept()).isEmpty();
        assertThat(warnings).containsExactly(SdocMediaWriter.ALL_UNREVIEWED);
        assertThat(report.get("unreviewed"))
                .isEqualTo(List.of(Map.of("page", 0, "label", "第 1 页")));
    }

    @Test
    @DisplayName("Given 设了课程设定的单页手动配音（无 reviewedOnly）When 取要处理的页 Then 未审核的页照常处理，报告不带 unreviewed")
    void should_process_unreviewed_page_when_manual() {
        // 准备参数
        var snapshot =
                snapshot(Map.of("audience", "初中生"), pendingNarration("一。"), pendingNarration("二。"));
        Map<String, Object> input = Map.of("pages", List.of(0));
        var warnings = new ArrayList<String>();

        // 调用
        var gated = SdocMediaWriter.reviewedPages(snapshot, input, warnings);

        // 断言
        assertThat(gated.kept()).extracting(PresentationPages.Page::index).containsExactly(0);
        assertThat(SdocMediaWriter.report(warnings, gated)).containsOnlyKeys("warnings");
    }

    @Test
    @DisplayName(
            "Given reviewedOnly 且指定页（或全部页）都未通过 When 提交 Then 拒绝；有一页通过 Then 接受；未带 reviewedOnly Then 不检查")
    void should_reject_submit_when_reviewed_only_and_none_approved() {
        // 准备参数
        var snapshot = snapshot(null, pendingNarration("一。"), approvedNarration("二。", "二。"));
        var allPending = snapshot(null, pendingNarration("一。"), pendingNarration("二。"));

        // 调用 + 断言
        assertThatThrownBy(() -> SdocMediaService.checkReviewed(snapshot, List.of(0), true))
                .hasMessageContaining("所选页还没有在审核台通过");
        assertThatThrownBy(() -> SdocMediaService.checkReviewed(allPending, List.of(), true))
                .hasMessageContaining("所选页还没有在审核台通过");
        SdocMediaService.checkReviewed(snapshot, List.of(0, 1), true);
        SdocMediaService.checkReviewed(snapshot, List.of(), true);
        SdocMediaService.checkReviewed(allPending, List.of(0), false);
    }
}
