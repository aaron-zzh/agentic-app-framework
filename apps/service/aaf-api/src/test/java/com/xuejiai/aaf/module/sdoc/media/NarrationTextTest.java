package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 讲稿分句、按字数估算时间与讲稿哈希单元测试（与前端 paged-timeline、presentation/review 一致）。 */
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

    @Test
    @DisplayName("Given 讲稿 When 计算讲稿哈希 Then 为去首尾空白后 UTF-8 的完整 SHA-256，与平台摘要一致")
    void should_hash_transcript_when_given() throws Exception {
        // 断言：公共测试向量（前端 review.test.ts 同一组）
        assertThat(NarrationText.transcriptHash("abc"))
                .isEqualTo("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assertThat(NarrationText.transcriptHash(" \n abc\u3000\t"))
                .isEqualTo(NarrationText.transcriptHash("abc"));
        var chinese = "你好，世界。";
        var expected =
                HexFormat.of()
                        .formatHex(
                                MessageDigest.getInstance("SHA-256")
                                        .digest(chinese.getBytes(StandardCharsets.UTF_8)));
        assertThat(NarrationText.transcriptHash(chinese))
                .isEqualTo(expected)
                .isEqualTo("6ac5565122a5e33aa2289d893a24f2aafe9ab98a42f5128e736dbce6c6e6de8c");
        assertThat(NarrationText.transcriptHash(null)).isEqualTo(NarrationText.transcriptHash(""));
    }

    @Test
    @DisplayName("Given 讲稿与语速 When 估算朗读秒数 Then 非空白字符 × 250 毫秒 ÷ 语速")
    void should_estimate_seconds_when_transcript_given() {
        // 8 个非空白字符（含标点），空格与换行不计
        assertThat(NarrationText.estimateSeconds("你好， 世界。\n再见", 1.0)).isEqualTo(2.0);
        assertThat(NarrationText.estimateSeconds("你好， 世界。\n再见", 2.0)).isEqualTo(1.0);
        assertThat(NarrationText.estimateSeconds("你好， 世界。\n再见", 0)).isEqualTo(2.0);
        assertThat(NarrationText.estimateSeconds("", 1.0)).isZero();
        assertThat(NarrationText.estimateSeconds(null, 1.0)).isZero();
    }
}
