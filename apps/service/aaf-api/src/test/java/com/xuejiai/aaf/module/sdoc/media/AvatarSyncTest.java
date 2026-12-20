package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Random;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AvatarSyncTest {

    private static final int BYTES_PER_MS = WavAudio.BYTES_PER_MS;

    @Test
    @DisplayName("Given 视频裁掉配音开头 190 毫秒 When 估算偏移 Then 返回 190")
    void should_find_offset_when_clip_starts_late_in_source() {
        var source = speechLike(8_000, 7);
        var clip = slice(source, 190, 8_000);

        assertThat(AvatarSync.offsetMs(source, clip)).isEqualTo(190);
    }

    @Test
    @DisplayName("Given 视频前面多了 120 毫秒静音 When 估算偏移 Then 返回 -120")
    void should_find_negative_offset_when_clip_has_leading_silence() {
        var source = speechLike(8_000, 11);
        var clip = concat(new byte[120 * BYTES_PER_MS], source);

        assertThat(AvatarSync.offsetMs(source, clip)).isEqualTo(-120);
    }

    @Test
    @DisplayName("Given 视频无声 When 估算偏移 Then 返回 0")
    void should_return_zero_when_clip_is_silent() {
        var source = speechLike(8_000, 3);

        assertThat(AvatarSync.offsetMs(source, new byte[8_000 * BYTES_PER_MS])).isZero();
    }

    @Test
    @DisplayName("Given 实测偏移 When 计算推迟量 Then 减去画面提前量，无法判断时仍为 0")
    void should_subtract_lip_lead_when_offset_measured() {
        assertThat(AvatarSync.delayMs(190)).isEqualTo(180);
        assertThat(AvatarSync.delayMs(-120)).isEqualTo(-130);
        assertThat(AvatarSync.delayMs(0)).isZero();
    }

    /** 模拟语音：每 150～400 毫秒交替有声（随机噪声）与停顿。 */
    private static byte[] speechLike(int ms, long seed) {
        var random = new Random(seed);
        var pcm = new byte[ms * BYTES_PER_MS];
        var t = 0;
        var voiced = true;
        while (t < ms) {
            var length = 150 + random.nextInt(250);
            for (var k = t; k < Math.min(ms, t + length); k++) {
                for (var s = 0; s < BYTES_PER_MS; s += 2) {
                    var value = voiced ? (short) (random.nextGaussian() * 6_000) : 0;
                    pcm[k * BYTES_PER_MS + s] = (byte) value;
                    pcm[k * BYTES_PER_MS + s + 1] = (byte) (value >> 8);
                }
            }
            t += length;
            voiced = !voiced;
        }
        return pcm;
    }

    private static byte[] slice(byte[] pcm, int startMs, int endMs) {
        var out = new byte[(endMs - startMs) * BYTES_PER_MS];
        System.arraycopy(pcm, startMs * BYTES_PER_MS, out, 0, out.length);
        return out;
    }

    private static byte[] concat(byte[] first, byte[] second) {
        var out = new byte[first.length + second.length];
        System.arraycopy(first, 0, out, 0, first.length);
        System.arraycopy(second, 0, out, first.length, second.length);
        return out;
    }
}
