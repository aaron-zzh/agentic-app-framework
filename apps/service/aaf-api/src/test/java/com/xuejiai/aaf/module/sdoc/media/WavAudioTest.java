package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.common.exception.BusinessException;

/** WAV 封装、解析、拼接与截取单元测试。 */
class WavAudioTest {

    @Test
    @DisplayName("Given 一段 PCM When 封装后再解析 Then 取回原 PCM 且头为 44 字节")
    void should_round_trip_when_wrap_then_parse() {
        // 准备参数
        var pcm = new byte[WavAudio.BYTES_PER_MS * 10];
        pcm[0] = 1;
        pcm[pcm.length - 1] = 2;

        // 调用
        var wav = WavAudio.wrap(pcm);

        // 断言
        assertThat(wav).hasSize(44 + pcm.length);
        assertThat(WavAudio.pcmOf(wav)).isEqualTo(pcm);
        assertThat(WavAudio.durationMs(pcm.length)).isEqualTo(10);
    }

    @Test
    @DisplayName("Given 非 WAV 字节 When 解析 Then 抛出业务异常")
    void should_throw_when_not_wav() {
        assertThatThrownBy(() -> WavAudio.pcmOf(new byte[] {1, 2, 3}))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("Given 两句与停顿 When 拼接 Then 句间插静音、最后一句后不插")
    void should_insert_silence_between_sentences_when_concat() {
        // 准备参数
        var first = new byte[WavAudio.BYTES_PER_MS * 100];
        var second = new byte[WavAudio.BYTES_PER_MS * 200];

        // 调用
        var pcm =
                WavAudio.concat(
                        List.of(new WavAudio.Piece(first, 300), new WavAudio.Piece(second, 500)));

        // 断言
        assertThat(WavAudio.durationMs(pcm.length)).isEqualTo(100 + 300 + 200);
    }

    @Test
    @DisplayName("Given 一段 PCM When 截取区间 Then 按毫秒对齐并截在末尾")
    void should_slice_by_ms_when_range_given() {
        // 准备参数
        var pcm = new byte[WavAudio.BYTES_PER_MS * 1000];

        // 调用 + 断言
        assertThat(WavAudio.slice(pcm, 200, 700)).hasSize(WavAudio.BYTES_PER_MS * 500);
        assertThat(WavAudio.slice(pcm, 900, 5000)).hasSize(WavAudio.BYTES_PER_MS * 100);
    }
}
