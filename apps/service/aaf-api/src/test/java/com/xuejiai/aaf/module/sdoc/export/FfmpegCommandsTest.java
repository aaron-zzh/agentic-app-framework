package com.xuejiai.aaf.module.sdoc.export;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Frame;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;

/** ffmpeg 参数组装单元测试（不执行 ffmpeg）。 */
class FfmpegCommandsTest {

    private static final Size OUTPUT = new Size(1920, 1080);

    @Test
    @DisplayName("Given 无配音无数字人无字幕 When 组装页命令 Then 用 anullsrc 静音且编码为 H.264 + AAC 30fps yuv420p")
    void should_build_silent_page_command() {
        var spec =
                new FfmpegCommands.PageSpec(
                        "p001.png", null, 3_000, OUTPUT, null, List.of(), null, "p001.mp4");

        var args = FfmpegCommands.page("ffmpeg", spec);

        assertThat(args.getFirst()).isEqualTo("ffmpeg");
        assertThat(String.join(" ", args))
                .contains("-loop 1 -framerate 30 -i p001.png")
                .contains("-f lavfi -i anullsrc=r=48000:cl=stereo")
                .contains("-t 3.000")
                .contains("-c:v libx264")
                .contains("-pix_fmt yuv420p")
                .contains("-c:a aac")
                .contains("-r 30");
        assertThat(args.getLast()).isEqualTo("p001.mp4");
        assertThat(FfmpegCommands.filterGraph(spec))
                .isEqualTo(
                        "[0:v]scale=1920:1080,setsar=1,format=yuv420p[b0];[b0]null[v];"
                                + "[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad[a]");
    }

    @Test
    @DisplayName("Given 配音、两段数字人与字幕 When 组装页命令 Then 段按 itsoffset 输入、圆形遮罩并按时间叠加后烧录字幕")
    void should_build_page_command_with_avatar_and_subtitles() {
        // 准备参数
        var clips =
                List.of(
                        new FfmpegCommands.AvatarClip("p002-a0.mp4", 0, 18_000),
                        new FfmpegCommands.AvatarClip("p002-a1.mp4", 18_000, 25_500));
        var spec =
                new FfmpegCommands.PageSpec(
                        "p002.png",
                        "p002.wav",
                        26_000,
                        OUTPUT,
                        new Frame(1580, 560, 280, 280),
                        clips,
                        "p002.ass",
                        "p002.mp4");

        // 调用
        var args = FfmpegCommands.page("/usr/bin/ffmpeg", spec);
        var graph = FfmpegCommands.filterGraph(spec);

        // 断言
        var joined = String.join(" ", args);
        assertThat(joined)
                .contains("-i p002.wav")
                .contains("-itsoffset 0.000 -i p002-a0.mp4")
                .contains("-itsoffset 18.000 -i p002-a1.mp4")
                .doesNotContain("anullsrc");
        assertThat(graph)
                .contains("[2:v]scale=280:280:force_original_aspect_ratio=increase,crop=280:280")
                .contains("a='if(lte(hypot(X-W/2,Y-H/2),W/2),255,0)'")
                .contains(
                        "[b0][m0]overlay=x=1580:y=560:eof_action=pass:enable='between(t,0.000,18.000)'[b1]")
                .contains(
                        "[b1][m1]overlay=x=1580:y=560:eof_action=pass:enable='between(t,18.000,25.500)'[b2]")
                .contains("[b2]ass=filename=p002.ass[v]");
        assertThat(args).containsSequence("-map", "[v]", "-map", "[a]");
    }

    @Test
    @DisplayName("Given 片段文件 When 组装拼接 Then 列表为 ffconcat 且流复制加 faststart")
    void should_build_concat() {
        assertThat(FfmpegCommands.concatList(List.of("p001.mp4", "it's.mp4")))
                .isEqualTo("ffconcat version 1.0\nfile 'p001.mp4'\nfile 'it'\\''s.mp4'\n");
        assertThat(FfmpegCommands.concat("ffmpeg", "list.txt", "out.mp4"))
                .containsSequence(
                        "-f",
                        "concat",
                        "-safe",
                        "0",
                        "-i",
                        "list.txt",
                        "-c",
                        "copy",
                        "-movflags",
                        "+faststart",
                        "out.mp4");
    }

    @Test
    @DisplayName("Given 毫秒 When 转秒 Then 三位小数且不受地区影响")
    void should_format_seconds() {
        assertThat(FfmpegCommands.seconds(1_234)).isEqualTo("1.234");
        assertThat(FfmpegCommands.seconds(-1)).isEqualTo("0.000");
    }
}
