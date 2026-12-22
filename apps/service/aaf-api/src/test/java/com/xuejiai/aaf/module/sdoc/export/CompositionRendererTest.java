package com.xuejiai.aaf.module.sdoc.export;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Frame;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;

/** 导出片段缓存键单元测试（不执行 ffmpeg、不访问存储）。 */
class CompositionRendererTest {

    private static final Size OUTPUT = new Size(1920, 1080);
    private static final Frame AVATAR = new Frame(1580, 560, 280, 280);

    @TempDir Path dir;

    @Test
    @DisplayName("Given 内容相同而文件名与输出名不同 When 算缓存键 Then 键相同")
    void should_ignore_file_names_when_content_is_same() throws IOException {
        write("p001.png", "page");
        write("p001-a0.mp4", "clip");
        write("p001.ass", "subs");
        write("p007.png", "page");
        write("p007-a0.mp4", "clip");
        write("p007.ass", "subs");

        var first = spec("p001", 8_660, 180);
        var second = spec("p007", 8_660, 180);

        assertThat(CompositionRenderer.cacheKey(first, dir))
                .isEqualTo(CompositionRenderer.cacheKey(second, dir))
                .hasSize(64);
    }

    @Test
    @DisplayName("Given 背景、字幕、数字人段、偏移或帧数任一变化 When 算缓存键 Then 键不同")
    void should_change_key_when_any_input_changes() throws IOException {
        write("p001.png", "page");
        write("p001-a0.mp4", "clip");
        write("p001.ass", "subs");
        var base = CompositionRenderer.cacheKey(spec("p001", 8_660, 180), dir);

        assertThat(CompositionRenderer.cacheKey(spec("p001", 8_700, 180), dir)).isNotEqualTo(base);
        assertThat(CompositionRenderer.cacheKey(spec("p001", 8_660, 150), dir)).isNotEqualTo(base);

        write("p001.ass", "subs changed");
        assertThat(CompositionRenderer.cacheKey(spec("p001", 8_660, 180), dir)).isNotEqualTo(base);
        write("p001.ass", "subs");

        write("p001.png", "page changed");
        assertThat(CompositionRenderer.cacheKey(spec("p001", 8_660, 180), dir)).isNotEqualTo(base);
        write("p001.png", "page");

        write("p001-a0.mp4", "clip changed");
        assertThat(CompositionRenderer.cacheKey(spec("p001", 8_660, 180), dir)).isNotEqualTo(base);
        write("p001-a0.mp4", "clip");

        assertThat(CompositionRenderer.cacheKey(spec("p001", 8_660, 180), dir)).isEqualTo(base);
    }

    @Test
    @DisplayName("Given 有数字人方框但没有段 When 算缓存键 Then 与没有数字人方框相同")
    void should_ignore_avatar_frame_without_clips() throws IOException {
        write("p001.png", "page");
        var withFrame =
                new FfmpegCommands.PageSpec(
                        "p001.png", 3_000, OUTPUT, AVATAR, List.of(), null, "p001.mp4");
        var withoutFrame =
                new FfmpegCommands.PageSpec(
                        "p001.png", 3_000, OUTPUT, null, List.of(), null, "p001.mp4");

        assertThat(CompositionRenderer.cacheKey(withFrame, dir))
                .isEqualTo(CompositionRenderer.cacheKey(withoutFrame, dir));
    }

    private FfmpegCommands.PageSpec spec(String prefix, long durationMs, long offsetMs) {
        return new FfmpegCommands.PageSpec(
                prefix + ".png",
                durationMs,
                OUTPUT,
                AVATAR,
                List.of(new FfmpegCommands.AvatarClip(prefix + "-a0.mp4", 0, durationMs, offsetMs)),
                prefix + ".ass",
                prefix + ".mp4");
    }

    private void write(String name, String content) throws IOException {
        Files.writeString(dir.resolve(name), content, StandardCharsets.UTF_8);
    }
}
