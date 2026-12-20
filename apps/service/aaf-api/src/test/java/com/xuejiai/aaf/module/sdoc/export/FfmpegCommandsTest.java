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
    @DisplayName("Given 无数字人无字幕 When 组装页命令 Then 只出画面、按整帧截断且编码为 H.264 30fps yuv420p")
    void should_build_silent_page_command() {
        var spec =
                new FfmpegCommands.PageSpec(
                        "p001.png", 3_010, OUTPUT, null, List.of(), null, "p001.mp4");

        var args = FfmpegCommands.page("ffmpeg", spec);

        assertThat(args.getFirst()).isEqualTo("ffmpeg");
        assertThat(String.join(" ", args))
                .contains("-loop 1 -framerate 30 -i p001.png")
                .contains("-an")
                .contains("-frames:v 91")
                .contains("-c:v libx264")
                .contains("-pix_fmt yuv420p")
                .contains("-r 30")
                .doesNotContain("-c:a")
                .doesNotContain("anullsrc");
        assertThat(args.getLast()).isEqualTo("p001.mp4");
        assertThat(FfmpegCommands.filterGraph(spec))
                .isEqualTo("[0:v]scale=1920:1080,setsar=1,format=yuv420p[b0];[b0]null[v]");
    }

    @Test
    @DisplayName("Given 两段数字人与字幕 When 组装页命令 Then 段按 itsoffset 输入、对齐口型、圆形遮罩并按时间叠加后烧录字幕")
    void should_build_page_command_with_avatar_and_subtitles() {
        // 准备参数
        var clips =
                List.of(
                        new FfmpegCommands.AvatarClip("p002-a0.mp4", 0, 18_000, 190),
                        new FfmpegCommands.AvatarClip("p002-a1.mp4", 18_000, 25_500, 0));
        var spec =
                new FfmpegCommands.PageSpec(
                        "p002.png",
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
                .contains("-itsoffset 0.000 -i p002-a0.mp4")
                .contains("-itsoffset 18.000 -i p002-a1.mp4")
                .doesNotContain("anullsrc");
        assertThat(graph)
                .contains(
                        "[1:v]tpad=start_duration=0.190:start_mode=clone,scale=280:280:force_original_aspect_ratio=increase,crop=280:280")
                .contains("[2:v]scale=280:280:force_original_aspect_ratio=increase,crop=280:280")
                .contains("a='if(lte(hypot(X-W/2,Y-H/2),W/2),255,0)'")
                .contains(
                        "[b0][m0]overlay=x=1580:y=560:eof_action=pass:enable='between(t,0.000,18.000)'[b1]")
                .contains(
                        "[b1][m1]overlay=x=1580:y=560:eof_action=pass:enable='between(t,18.000,25.500)'[b2]")
                .contains("[b2]ass=filename=p002.ass[v]");
        assertThat(args).containsSequence("-map", "[v]", "-an");
    }

    @Test
    @DisplayName("Given 口型偏移 When 组装对齐滤镜 Then 偏早补首帧、偏晚裁开头、无偏移为空")
    void should_build_align_filter() {
        assertThat(FfmpegCommands.alignFilter(190))
                .isEqualTo("tpad=start_duration=0.190:start_mode=clone,");
        assertThat(FfmpegCommands.alignFilter(-120))
                .isEqualTo("trim=start=0.120,setpts=PTS-STARTPTS,");
        assertThat(FfmpegCommands.alignFilter(0)).isEmpty();
    }

    @Test
    @DisplayName("Given 片段与各页配音 When 组装成片 Then 画面流复制、音轨按页帧数裁剪补齐后整片编码 AAC")
    void should_assemble_video_with_frame_exact_audio() {
        assertThat(FfmpegCommands.concatList(List.of("p001.mp4", "it's.mp4")))
                .isEqualTo("ffconcat version 1.0\nfile 'p001.mp4'\nfile 'it'\\''s.mp4'\n");
        var audios =
                List.of(
                        new FfmpegCommands.PageAudio("p001.wav", 260),
                        new FfmpegCommands.PageAudio(null, 90));
        var args = FfmpegCommands.assemble("ffmpeg", "list.txt", audios, "out.mp4");
        assertThat(String.join(" ", args))
                .contains(
                        "-f concat -safe 0 -i list.txt -i p001.wav -f lavfi -i anullsrc=r=48000:cl=stereo")
                .contains("-map 0:v -map [a] -c:v copy -c:a aac")
                .contains("-movflags +faststart");
        assertThat(args.getLast()).isEqualTo("out.mp4");
        assertThat(FfmpegCommands.audioGraph(audios))
                .isEqualTo(
                        "[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                                + "atrim=end=8.666667,apad=whole_dur=8.666667[a0];"
                                + "[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                                + "atrim=end=3.000000,apad=whole_dur=3.000000[a1];"
                                + "[a0][a1]concat=n=2:v=0:a=1[a]");
        assertThat(FfmpegCommands.frames(8_660)).isEqualTo(260);
        assertThat(FfmpegCommands.frames(0)).isEqualTo(1);
    }

    @Test
    @DisplayName("Given 毫秒 When 转秒 Then 三位小数且不受地区影响")
    void should_format_seconds() {
        assertThat(FfmpegCommands.seconds(1_234)).isEqualTo("1.234");
        assertThat(FfmpegCommands.seconds(-1)).isEqualTo("0.000");
    }
}
