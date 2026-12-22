package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 讲稿审核状态读取单元测试：通过绑定讲稿哈希、目标时长与语速取值、超时推算。 */
class ReviewStateTest {

    private static Map<String, Object> narration(String transcript, Object review) {
        var data = new HashMap<String, Object>();
        data.put("transcript", transcript);
        if (review != null) {
            data.put("review", review);
        }
        return data;
    }

    @Test
    @DisplayName("Given 已通过且哈希与当前讲稿一致 When 判断 Then 为已通过")
    void should_be_approved_when_hash_matches() {
        // 准备参数
        var review =
                Map.of(
                        "status",
                        "approved",
                        "transcriptHash",
                        NarrationText.transcriptHash("讲稿。"),
                        "by",
                        1);

        // 调用 + 断言：首尾空白不影响
        assertThat(ReviewState.approved(narration(" 讲稿。\n", review))).isTrue();
    }

    @Test
    @DisplayName("Given 讲稿改过、待审核、缺哈希或没有审核状态 When 判断 Then 都不算通过")
    void should_not_be_approved_when_changed_or_pending() {
        var hash = NarrationText.transcriptHash("讲稿。");
        assertThat(
                        ReviewState.approved(
                                narration(
                                        "改过的讲稿。",
                                        Map.of("status", "approved", "transcriptHash", hash))))
                .isFalse();
        assertThat(
                        ReviewState.approved(
                                narration(
                                        "讲稿。",
                                        Map.of("status", "pending", "transcriptHash", hash))))
                .isFalse();
        assertThat(ReviewState.approved(narration("讲稿。", Map.of("status", "approved")))).isFalse();
        assertThat(ReviewState.approved(narration("讲稿。", null))).isFalse();
        assertThat(ReviewState.approved(null)).isFalse();
    }

    @Test
    @DisplayName("Given 大纲建议时长与课程设定 When 取目标时长 Then 大纲优先、其次课程设定、默认 40 秒")
    void should_pick_target_seconds_by_priority() {
        var course = CourseSettings.of(Map.of("pageSeconds", 60));
        assertThat(ReviewState.targetSeconds(Map.of("seconds", 35), course)).isEqualTo(35);
        assertThat(ReviewState.targetSeconds(Map.of("goal", "引出主题"), course)).isEqualTo(60);
        assertThat(ReviewState.targetSeconds(null, CourseSettings.EMPTY)).isEqualTo(40);
        assertThat(ReviewState.targetSeconds(null, null)).isEqualTo(40);
    }

    @Test
    @DisplayName("Given 课程设定与上次配音的语速 When 取语速 Then 课程设定优先、其次上次配音、默认 1.0")
    void should_pick_rate_by_priority() {
        var voiced = Map.of("voice", Map.of("rate", 1.5));
        assertThat(ReviewState.rate(voiced, CourseSettings.of(Map.of("rate", 0.8)))).isEqualTo(0.8);
        assertThat(ReviewState.rate(voiced, CourseSettings.EMPTY)).isEqualTo(1.5);
        assertThat(ReviewState.rate(Map.of(), null)).isEqualTo(1.0);
    }

    @Test
    @DisplayName("Given 讲稿估算时长 When 与目标的 1.3 倍比较 Then 超过才算超时")
    void should_mark_overtime_when_estimate_exceeds_factor() {
        // 目标 40 秒的 1.3 倍为 52 秒：200 字 × 250 毫秒 = 50 秒不超，220 字 = 55 秒超
        assertThat(ReviewState.overtime("字".repeat(200), 1.0, 40)).isFalse();
        assertThat(ReviewState.overtime("字".repeat(220), 1.0, 40)).isTrue();
        // 语速 2.0 时同样字数只需一半时间
        assertThat(ReviewState.overtime("字".repeat(220), 2.0, 40)).isFalse();
    }

    @Test
    @DisplayName("Given 新生成讲稿 When 取待审核状态 Then 只有 status=pending")
    void should_only_have_pending_status() {
        assertThat(ReviewState.pending()).isEqualTo(Map.of("status", "pending"));
    }
}
