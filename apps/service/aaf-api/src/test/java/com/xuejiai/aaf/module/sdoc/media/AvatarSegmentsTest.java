package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 数字人视频按句边界切段单元测试。 */
class AvatarSegmentsTest {

    private static final long MAX = 19_000;

    @Test
    @DisplayName("Given 整页音频不超过上限 When 切段 Then 整页为一段")
    void should_return_single_segment_when_short() {
        assertThat(AvatarSegments.plan(List.of(0L, 5_000L), 12_000, MAX))
                .containsExactly(new AvatarSegments.Segment(0, 12_000));
    }

    @Test
    @DisplayName("Given 整页超过上限 When 切段 Then 在句子起点切开且每段不超过上限")
    void should_split_at_sentence_bounds_when_long() {
        // 准备参数：句子起点 0、8s、16s、24s，整页 30s
        var starts = List.of(0L, 8_000L, 16_000L, 24_000L);

        // 调用
        var segments = AvatarSegments.plan(starts, 30_000, MAX);

        // 断言
        assertThat(segments)
                .containsExactly(
                        new AvatarSegments.Segment(0, 16_000),
                        new AvatarSegments.Segment(16_000, 30_000));
        assertThat(segments).allMatch(segment -> segment.durationMs() <= MAX);
    }

    @Test
    @DisplayName("Given 某句超过上限 When 切段 Then 抛出单句过长并带句序")
    void should_throw_when_sentence_too_long() {
        assertThatThrownBy(() -> AvatarSegments.plan(List.of(0L, 2_000L), 25_000, MAX))
                .isInstanceOf(AvatarSegments.SentenceTooLongException.class)
                .satisfies(
                        error ->
                                assertThat(
                                                ((AvatarSegments.SentenceTooLongException) error)
                                                        .sentenceIndex())
                                        .isEqualTo(1));
    }

    @Test
    @DisplayName("Given 空音频 When 切段 Then 没有段")
    void should_return_empty_when_no_audio() {
        assertThat(AvatarSegments.plan(List.of(), 0, MAX)).isEmpty();
    }
}
