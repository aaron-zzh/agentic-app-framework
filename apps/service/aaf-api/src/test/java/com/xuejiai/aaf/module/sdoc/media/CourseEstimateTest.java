package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 「生成课程」预估的算术单元测试（AAF-144 #14419）：配音逐句计价，数字人按段向上取整秒计价，已生成的不重复计费；未开启数字人时不计数字人。 */
class CourseEstimateTest {

    private static final long MAX_MS = 19_000;

    /** 一句配音的积分：按字符数（测试用） */
    private static long sentenceCredits(String sentence) {
        return sentence.length();
    }

    /** 数字人每秒 10 积分（测试用） */
    private static int segmentCredits(int seconds) {
        return seconds * 10;
    }

    private static PresentationPages.Page page(int index, Map<String, Object> narration) {
        return new PresentationPages.Page(
                index, "p" + index, "s" + index, "n" + index, "第" + index + "页", "", narration);
    }

    /** 开启数字人的课程设定 */
    private static final CourseSettings AVATAR_ON =
            CourseSettings.of(Map.of("avatarEnabled", true));

    private static CourseEstimate.Result estimate(PresentationPages.Page... pages) {
        return estimate(AVATAR_ON, pages);
    }

    private static CourseEstimate.Result estimate(
            CourseSettings course, PresentationPages.Page... pages) {
        return CourseEstimate.estimate(
                List.of(pages),
                course,
                CourseEstimateTest::sentenceCredits,
                CourseEstimateTest::segmentCredits,
                MAX_MS,
                MODEL,
                VOICE);
    }

    private static final String MODEL = "tts-model";
    private static final String VOICE = "voice-a";

    /** 配音待更新的页：两句各 10 秒，首句停顿 2 秒，末句停顿 800 毫秒；第二句音频的 hash 由 secondHash 给出 */
    private static Map<String, Object> staleVoiced(String secondHash) {
        var data = new HashMap<String, Object>();
        data.put("transcript", "第一句。第二句。");
        data.put("timing", "audio");
        data.put("audio", Map.of("source", "sys.file", "id", "9"));
        data.put("audioHash", "h1");
        data.put("audioStale", true);
        data.put("voice", Map.of("voice", VOICE, "rate", 1.0));
        data.put(
                "cues",
                List.of(
                        Map.of(
                                "text", "第一句。",
                                "startMs", 0,
                                "endMs", 10_000,
                                "pauseMs", 2_000,
                                "audio", sentenceAudio(sentenceHash("第一句。"))),
                        Map.of(
                                "text", "第二句。",
                                "startMs", 10_300,
                                "endMs", 20_300,
                                "pauseMs", 800,
                                "audio", sentenceAudio(secondHash))));
        data.put("avatar", Map.of("audioHash", "h1", "stale", false, "segments", List.of(1)));
        return data;
    }

    private static String sentenceHash(String text) {
        return NarrationText.hash(text, VOICE, 1.0, MODEL);
    }

    private static Map<String, Object> sentenceAudio(String hash) {
        return Map.of("fileId", 7, "hash", hash, "durationMs", 10_000);
    }

    @Test
    @DisplayName("Given 配音待更新且句子音频都能复用 When 预估 Then 配音不计费，数字人按含新停顿的时长计")
    void should_reassemble_without_tts_when_all_sentences_reusable() {
        // 准备参数：重新拼接 10 + 2（句间停顿）+ 10 = 22 秒，末句停顿不计
        var page = page(0, staleVoiced(sentenceHash("第二句。")));

        // 调用
        var result = estimate(page);

        // 断言：数字人按句切为 12 + 10 秒，计费 120 + 100
        assertThat(result.narrationSeconds()).isEqualTo(22);
        assertThat(result.avatarSeconds()).isEqualTo(22);
        assertThat(result.credits()).isEqualTo(120 + 100);
    }

    @Test
    @DisplayName("Given 配音待更新但有句子音频不能复用 When 预估 Then 配音逐句计价")
    void should_price_sentences_when_some_sentence_not_reusable() {
        // 准备参数：第二句 hash 不同（如换了音色）
        var page = page(0, staleVoiced("other"));

        // 调用
        var result =
                CourseEstimate.estimate(
                        List.of(page),
                        CourseSettings.EMPTY,
                        CourseEstimateTest::sentenceCredits,
                        CourseEstimateTest::segmentCredits,
                        MAX_MS,
                        MODEL,
                        VOICE);

        // 断言：两句各 4 字，配音 4 + 4，未开启数字人不计
        assertThat(result.credits()).isEqualTo(8);
        assertThat(result.avatarSeconds()).isZero();
    }

    /** 已配音的页：两句，起点 0 与 15 秒，整页 30 秒 */
    private static Map<String, Object> voiced(Map<String, Object> avatar) {
        var data = new HashMap<String, Object>();
        data.put("transcript", "第一句。第二句。");
        data.put("timing", "audio");
        data.put("audio", Map.of("source", "sys.file", "id", "9"));
        data.put("audioHash", "h1");
        data.put(
                "cues",
                List.of(
                        Map.of("id", "c1", "startMs", 0, "endMs", 15_000),
                        Map.of("id", "c2", "startMs", 15_000, "endMs", 30_000)));
        if (avatar != null) {
            data.put("avatar", avatar);
        }
        return data;
    }

    @Test
    @DisplayName("Given 未配音的页 When 预估 Then 配音逐句计价且数字人按估算时长向上取整秒计价")
    void should_price_sentences_and_avatar_when_not_voiced() {
        // 准备参数：两句各 5 字，每句 1.25 秒，共 2.5 秒
        var page = page(0, new HashMap<>(Map.of("transcript", "一二三四。五六七八。")));

        // 调用
        var result = estimate(page);

        // 断言：配音 5 + 5，数字人一段 3 秒 × 10
        assertThat(result.pages()).isEqualTo(1);
        assertThat(result.narrationSeconds()).isEqualTo(3);
        assertThat(result.avatarSeconds()).isEqualTo(3);
        assertThat(result.credits()).isEqualTo(10 + 30);
    }

    @Test
    @DisplayName("Given 已配音且数字人未过期 When 预估 Then 不计费但计入配音时长")
    void should_not_charge_when_already_produced() {
        // 准备参数
        var page =
                page(0, voiced(Map.of("audioHash", "h1", "stale", false, "segments", List.of(1))));

        // 调用
        var result = estimate(page);

        // 断言
        assertThat(result.credits()).isZero();
        assertThat(result.narrationSeconds()).isEqualTo(30);
        assertThat(result.avatarSeconds()).isZero();
    }

    @Test
    @DisplayName("Given 已配音但数字人过期 When 预估 Then 按实际音频切段、每段向上取整秒计价")
    void should_price_segments_by_real_audio_when_avatar_stale() {
        // 准备参数：30 秒超过单段上限，按句切为 15 + 15 秒
        var page =
                page(0, voiced(Map.of("audioHash", "h1", "stale", true, "segments", List.of(1))));

        // 调用
        var result = estimate(page);

        // 断言：配音不计费
        assertThat(result.avatarSeconds()).isEqualTo(30);
        assertThat(result.credits()).isEqualTo(150 + 150);
    }

    @Test
    @DisplayName("Given 讲稿为空的页 When 预估 Then 不计入")
    void should_skip_blank_transcript() {
        // 调用
        var result = estimate(page(0, new HashMap<>(Map.of("transcript", "  "))));

        // 断言
        assertThat(result.pages()).isZero();
        assertThat(result.credits()).isZero();
    }

    @Test
    @DisplayName("Given 单句超过单段上限 When 切段 Then 按上限均分")
    void should_split_evenly_when_sentence_too_long() {
        assertThat(CourseEstimate.segmentDurations(List.of(0L), 45_000, MAX_MS))
                .containsExactly(15_000L, 15_000L, 15_000L);
    }

    @Test
    @DisplayName("Given 段时长不足整秒 When 计费秒数 Then 向上取整且至少 1 秒")
    void should_ceil_billed_seconds() {
        assertThat(CourseEstimate.billedSeconds(1)).isEqualTo(1);
        assertThat(CourseEstimate.billedSeconds(15_001)).isEqualTo(16);
        assertThat(CourseEstimate.billedSeconds(0)).isEqualTo(1);
    }

    @Test
    @DisplayName("Given 课程设定未开启数字人 When 预估未配音的页 Then 只计配音，数字人时长与积分为 0")
    void should_skip_avatar_when_avatar_disabled() {
        // 准备参数
        var page = page(0, new HashMap<>(Map.of("transcript", "一二三四。五六七八。")));

        // 调用
        var result = estimate(CourseSettings.EMPTY, page);

        // 断言
        assertThat(result.narrationSeconds()).isEqualTo(3);
        assertThat(result.avatarSeconds()).isZero();
        assertThat(result.credits()).isEqualTo(10);
    }
}
