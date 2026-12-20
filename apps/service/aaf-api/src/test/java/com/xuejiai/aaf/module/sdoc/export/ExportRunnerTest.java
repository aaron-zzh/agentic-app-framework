package com.xuejiai.aaf.module.sdoc.export;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 导出执行器纯逻辑（时长、数字人可用性、WAV 时长）单元测试。 */
class ExportRunnerTest {

    @Test
    @DisplayName("Given 16kHz 单声道 PCM16 的 WAV 头 When 计算时长 Then 按 byteRate 与 data 大小")
    void should_compute_wav_duration() {
        // 准备参数：1 秒 = 32000 字节
        var header = wavHeader(32_000, 64_000);

        // 调用 + 断言
        assertThat(ExportRunner.wavDurationMs(header, 44 + 64_000)).isEqualTo(2_000);
        assertThat(ExportRunner.wavDurationMs("not a wav".getBytes(StandardCharsets.US_ASCII), 9))
                .isZero();
    }

    @Test
    @DisplayName("Given 无配音页 When 估算时长 Then 手动时长优先，否则按句子终点与字数取大，至少 3 秒")
    void should_estimate_silent_duration() {
        assertThat(
                        ExportRunner.silentDurationMs(
                                Map.of("duration", Map.of("mode", "manual", "ms", 4_000)),
                                Map.of(),
                                0))
                .isEqualTo(4_000);
        assertThat(
                        ExportRunner.silentDurationMs(
                                Map.of(), Map.of("transcript", "一二三四五六七八九十一二三四五六七八九十"), 2_000))
                .isEqualTo(5_000);
        assertThat(ExportRunner.silentDurationMs(Map.of(), Map.of(), 0)).isEqualTo(3_000);
    }

    @Test
    @DisplayName("Given 数字人数据 When 判断能否叠加 Then 未生成、过期、配音不一致都给出原因")
    void should_tell_avatar_missing_reason() {
        var segments =
                List.of(
                        Map.of(
                                "video", Map.of("source", "sys.file", "id", "1"),
                                "startMs", 0,
                                "endMs", 1_000));
        assertThat(ExportRunner.avatarMissingReason(Map.of(), false)).isEqualTo("没有配音");
        assertThat(ExportRunner.avatarMissingReason(Map.of(), true)).isEqualTo("未生成数字人视频");
        assertThat(
                        ExportRunner.avatarMissingReason(
                                Map.of("avatar", Map.of("stale", true, "segments", segments)),
                                true))
                .isEqualTo("数字人视频已过期");
        assertThat(
                        ExportRunner.avatarMissingReason(
                                Map.of(
                                        "audioHash",
                                        "b",
                                        "avatar",
                                        Map.of("audioHash", "a", "segments", segments)),
                                true))
                .isEqualTo("数字人视频已过期");
        assertThat(
                        ExportRunner.avatarMissingReason(
                                Map.of(
                                        "audioHash",
                                        "a",
                                        "avatar",
                                        Map.of(
                                                "audioHash",
                                                "a",
                                                "stale",
                                                false,
                                                "segments",
                                                segments)),
                                true))
                .isNull();
    }

    @Test
    @DisplayName("Given 分页视图 tracks When 取数字人 frame Then 取第一个 avatar 节点")
    void should_read_avatar_frame() {
        var tracks =
                List.of(
                        Map.of(
                                "nodes",
                                List.of(
                                        Map.of(
                                                "widget",
                                                "avatar",
                                                "frame",
                                                Map.of("x", 1, "y", 2, "w", 3, "h", 4)))));

        assertThat(ExportRunner.avatarFrameOf(tracks))
                .isEqualTo(new ExportGeometry.Frame(1, 2, 3, 4));
        assertThat(ExportRunner.avatarFrameOf(null)).isNull();
    }

    private static byte[] wavHeader(int byteRate, int dataSize) {
        var buffer = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
        buffer.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(36 + dataSize);
        buffer.put("WAVE".getBytes(StandardCharsets.US_ASCII));
        buffer.put("fmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16);
        buffer.putShort((short) 1).putShort((short) 1).putInt(16_000).putInt(byteRate);
        buffer.putShort((short) 2).putShort((short) 16);
        buffer.put("data".getBytes(StandardCharsets.US_ASCII)).putInt(dataSize);
        return buffer.array();
    }
}
