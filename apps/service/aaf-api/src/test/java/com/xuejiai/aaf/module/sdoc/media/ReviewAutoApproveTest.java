package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 一键生成的自动通过判定单元测试（AAF-144 #14419）：无风险且不超时才通过，通过绑定讲稿哈希。 */
class ReviewAutoApproveTest {

    private static final Instant NOW = Instant.parse("2026-12-20T08:00:00.123456Z");

    /** 40 字，语速 1.0 时约 10 秒 */
    private static final String SHORT = "一".repeat(40);

    @Test
    @DisplayName("Given 一键生成且无风险不超时 When 判定 Then 自动通过并绑定讲稿哈希")
    void should_approve_with_hash_when_no_risk_and_not_overtime() {
        // 调用
        var review = ReviewState.afterDraft(SHORT, List.of(), true, 1.0, 40, NOW);

        // 断言
        assertThat(review)
                .containsEntry("status", "approved")
                .containsEntry("transcriptHash", NarrationText.transcriptHash(SHORT))
                .containsEntry("by", "auto")
                .containsEntry("at", "2026-12-20T08:00:00.123Z");
        var data = new HashMap<String, Object>(Map.of("transcript", SHORT, "review", review));
        assertThat(ReviewState.approved(data)).isTrue();
    }

    @Test
    @DisplayName("Given 一键生成但有 AI 风险 When 判定 Then 待审核")
    void should_stay_pending_when_risky() {
        // 准备参数
        var risks = List.of(Map.of("code", "JARGON", "note", "RAG 未解释"));

        // 调用 + 断言
        assertThat(ReviewState.afterDraft(SHORT, risks, true, 1.0, 40, NOW))
                .isEqualTo(Map.of("status", "pending"));
    }

    @Test
    @DisplayName("Given 一键生成但估算超过目标 1.3 倍 When 判定 Then 待审核")
    void should_stay_pending_when_overtime() {
        // 准备参数：220 字约 55 秒，目标 40 秒的 1.3 倍为 52 秒
        var transcript = "一".repeat(220);

        // 调用 + 断言
        assertThat(ReviewState.afterDraft(transcript, List.of(), true, 1.0, 40, NOW))
                .isEqualTo(Map.of("status", "pending"));
    }

    @Test
    @DisplayName("Given 语速 1.5 使估算缩短到目标内 When 判定 Then 自动通过")
    void should_use_rate_when_estimating() {
        // 准备参数：220 字、语速 1.5 约 36.7 秒
        var transcript = "一".repeat(220);

        // 调用 + 断言
        assertThat(ReviewState.afterDraft(transcript, List.of(), true, 1.5, 40, NOW))
                .containsEntry("status", "approved");
    }

    @Test
    @DisplayName("Given 不是一键生成 When 判定 Then 待审核")
    void should_stay_pending_when_not_auto() {
        assertThat(ReviewState.afterDraft(SHORT, List.of(), false, 1.0, 40, NOW))
                .isEqualTo(Map.of("status", "pending"));
    }
}
