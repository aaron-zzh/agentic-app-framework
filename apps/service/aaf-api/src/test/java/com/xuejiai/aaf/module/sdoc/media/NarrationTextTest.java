package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 讲稿分句与按字数估算时间单元测试（与前端 paged-timeline 一致）。 */
class NarrationTextTest {

    @Test
    @DisplayName("Given 含中英文句末标点与换行的讲稿 When 分句 Then 按标点后与换行切开并去掉空句")
    void should_split_sentences_when_transcript_has_punctuation() {
        // 调用 + 断言
        assertThat(NarrationText.splitSentences("第一句。第二句！第三句?\n\n第四句；末尾"))
                .containsExactly("第一句。", "第二句！", "第三句?", "第四句；", "末尾");
    }

    @Test
    @DisplayName("Given 空讲稿 When 分句 Then 返回空列表")
    void should_return_empty_when_transcript_blank() {
        assertThat(NarrationText.splitSentences("")).isEmpty();
        assertThat(NarrationText.splitSentences(null)).isEmpty();
        assertThat(NarrationText.splitSentences("  \n ")).isEmpty();
    }

    @Test
    @DisplayName("Given 长短不同的句子 When 估算 Then 每秒 4 字、每句至少 1.5 秒且时间连续")
    void should_estimate_cues_when_sentences_given() {
        // 调用
        var cues = NarrationText.estimateCues("短。这是一个有十六个字的句子啊对吧。", "n1");

        // 断言
        assertThat(cues).hasSize(2);
        assertThat(cues.get(0))
                .containsEntry("id", "n1-c1")
                .containsEntry("startMs", 0L)
                .containsEntry("endMs", 1500L);
        assertThat(cues.get(1))
                .containsEntry("id", "n1-c2")
                .containsEntry("startMs", 1500L)
                .containsEntry("endMs", 1500L + 4000L);
    }

    @Test
    @DisplayName("Given 相同与不同的输入 When 计算哈希 Then 相同输入相同、拼接歧义不碰撞")
    void should_hash_stably_when_parts_given() {
        assertThat(NarrationText.hash("a", "b")).isEqualTo(NarrationText.hash("a", "b"));
        assertThat(NarrationText.hash("ab", "")).isNotEqualTo(NarrationText.hash("a", "b"));
        assertThat(NarrationText.hash("a")).hasSize(32);
    }
}
