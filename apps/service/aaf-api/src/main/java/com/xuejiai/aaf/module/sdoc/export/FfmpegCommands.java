package com.xuejiai.aaf.module.sdoc.export;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Frame;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;

/**
 * ffmpeg 参数组装（AAF-144 #14407），只拼参数不执行；在任务临时目录中运行，文件一律用相对文件名（避免 Windows 盘符的冒号在滤镜参数中被当作分隔符）。
 *
 * <p>每页一个只有画面的片段：背景静图 {@code -loop 1} + 数字人段（{@code -itsoffset} 对齐起点，按 offsetMs
 * 补首帧或裁开头对齐口型，缩放裁成正方形后用 {@code geq} 生成圆形 alpha，按时间 {@code overlay}）+ 可选 ASS 字幕 → H.264、30
 * fps、{@code yuv420p}，帧数按页时长向上取整。成片：画面 concat 分离器流复制，音轨把各页配音（没有时静音）裁剪或补齐到本页帧数的时长后整片编码一次 AAC，并
 * {@code +faststart}。
 */
final class FfmpegCommands {

    static final int FPS = 30;
    static final int AUDIO_RATE = 48_000;

    private FfmpegCommands() {}

    /**
     * 一段数字人视频。
     *
     * @param file 临时目录中的文件名
     * @param startMs 在本页中的起点
     * @param endMs 在本页中的终点
     * @param offsetMs 视频相对配音的偏移（见 AvatarSync）：为正时视频偏早，开头补 offsetMs 的首帧静止画面；为负时偏晚，裁掉开头
     */
    record AvatarClip(String file, long startMs, long endMs, long offsetMs) {}

    /**
     * 一页片段的输入。
     *
     * @param background 背景 PNG 文件名（已是输出尺寸）
     * @param durationMs 片段时长（按整帧向上取整，见 {@link #frames(long)}）
     * @param output 输出尺寸
     * @param avatar 数字人正方形区域（输出坐标）；没有数字人段时忽略
     * @param clips 数字人段；为空时不叠加
     * @param subtitles ASS 文件名；为空时不烧录
     * @param target 输出文件名
     */
    record PageSpec(
            String background,
            long durationMs,
            Size output,
            Frame avatar,
            List<AvatarClip> clips,
            String subtitles,
            String target) {}

    /**
     * 一页的配音（拼整片音轨用）。
     *
     * @param file 配音文件名；为空时静音
     * @param frames 本页视频帧数：音频裁剪或补静音到同样时长，各页音画严格对齐
     */
    record PageAudio(String file, int frames) {}

    /** 页时长对应的帧数（向上取整，至少 1 帧）。 */
    static int frames(long durationMs) {
        return (int) Math.max(1, Math.ceil(durationMs * FPS / 1000.0));
    }

    /** 一页片段的完整命令（含可执行文件）：只出画面，音轨在拼接时按帧数整片生成（见 {@link #assemble}）。 */
    static List<String> page(String ffmpeg, PageSpec spec) {
        var args =
                new ArrayList<String>(
                        List.of(ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "warning", "-y"));
        args.addAll(
                List.of("-loop", "1", "-framerate", String.valueOf(FPS), "-i", spec.background()));
        for (var clip : clipsOf(spec)) {
            args.addAll(List.of("-itsoffset", seconds(clip.startMs()), "-i", clip.file()));
        }
        args.addAll(List.of("-filter_complex", filterGraph(spec), "-map", "[v]", "-an"));
        args.addAll(List.of("-frames:v", String.valueOf(frames(spec.durationMs()))));
        args.addAll(videoEncoding());
        args.add(spec.target());
        return args;
    }

    /** 一页的滤镜图：输出标签 {@code [v]}。 */
    static String filterGraph(PageSpec spec) {
        var output = spec.output();
        var graph = new StringBuilder();
        graph.append(
                "[0:v]scale=%d:%d,setsar=1,format=yuv420p[b0]"
                        .formatted(output.width(), output.height()));
        var clips = clipsOf(spec);
        var last = "b0";
        for (var k = 0; k < clips.size(); k++) {
            var clip = clips.get(k);
            var side = spec.avatar().w();
            var mask = "m" + k;
            var next = "b" + (k + 1);
            graph.append(';')
                    .append("[%d:v]".formatted(k + 1))
                    .append(alignFilter(clip.offsetMs()))
                    .append(
                            "scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d,setsar=1,format=yuva420p,"
                                    .formatted(side, side, side, side))
                    .append(
                            "geq=lum='p(X,Y)':cb='p(X,Y)':cr='p(X,Y)':a='if(lte(hypot(X-W/2,Y-H/2),W/2),255,0)'")
                    .append('[')
                    .append(mask)
                    .append(']');
            graph.append(';')
                    .append('[')
                    .append(last)
                    .append("][")
                    .append(mask)
                    .append(']')
                    .append(
                            "overlay=x=%d:y=%d:eof_action=pass:enable='between(t,%s,%s)'"
                                    .formatted(
                                            spec.avatar().x(),
                                            spec.avatar().y(),
                                            seconds(clip.startMs()),
                                            seconds(clip.endMs())))
                    .append('[')
                    .append(next)
                    .append(']');
            last = next;
        }
        graph.append(';').append('[').append(last).append(']');
        if (spec.subtitles() != null) {
            graph.append("ass=filename=").append(spec.subtitles());
        } else {
            graph.append("null");
        }
        graph.append("[v]");
        return graph.toString();
    }

    /** concat 分离器的列表文件内容。 */
    static String concatList(List<String> files) {
        var out = new StringBuilder("ffconcat version 1.0\n");
        for (var file : files) {
            out.append("file '").append(file.replace("'", "'\\''")).append("'\n");
        }
        return out.toString();
    }

    /**
     * 拼接成片：画面按 concat 分离器流复制；音轨整片重新生成——每页配音裁剪或补静音到本页帧数对应的时长后 concat，再编码一次 AAC。
     *
     * <p>不逐页编码 AAC 再流复制拼接：每段 AAC 都带编码延迟与整帧补齐（约 20～30 毫秒），流复制拼接会逐页累积，音频越来越落后画面。
     */
    static List<String> assemble(
            String ffmpeg, String listFile, List<PageAudio> audios, String target) {
        var args =
                new ArrayList<String>(
                        List.of(ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "warning", "-y"));
        args.addAll(List.of("-f", "concat", "-safe", "0", "-i", listFile));
        for (var audio : audios) {
            if (audio.file() != null) {
                args.addAll(List.of("-i", audio.file()));
            } else {
                args.addAll(
                        List.of(
                                "-f",
                                "lavfi",
                                "-i",
                                "anullsrc=r=%d:cl=stereo".formatted(AUDIO_RATE)));
            }
        }
        args.addAll(List.of("-filter_complex", audioGraph(audios)));
        args.addAll(List.of("-map", "0:v", "-map", "[a]", "-c:v", "copy"));
        args.addAll(
                List.of(
                        "-c:a",
                        "aac",
                        "-b:a",
                        "128k",
                        "-ar",
                        String.valueOf(AUDIO_RATE),
                        "-ac",
                        "2",
                        "-movflags",
                        "+faststart",
                        target));
        return args;
    }

    /** 整片音轨滤镜：每页统一格式、裁剪并补静音到本页时长，按页序 concat，输出 {@code [a]}。 */
    static String audioGraph(List<PageAudio> audios) {
        var graph = new StringBuilder();
        for (var i = 0; i < audios.size(); i++) {
            var duration = frameSeconds(audios.get(i).frames());
            graph.append(
                            "[%d:a]aresample=%d,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                                    .formatted(i + 1, AUDIO_RATE))
                    .append(
                            "atrim=end=%s,apad=whole_dur=%s[a%d];"
                                    .formatted(duration, duration, i));
        }
        for (var i = 0; i < audios.size(); i++) {
            graph.append("[a").append(i).append(']');
        }
        graph.append("concat=n=%d:v=0:a=1[a]".formatted(audios.size()));
        return graph.toString();
    }

    /** 帧数对应的秒数（六位小数，避免逐页舍入累积）。 */
    static String frameSeconds(int frames) {
        return String.format(Locale.ROOT, "%.6f", frames / (double) FPS);
    }

    /** 口型对齐：视频偏早时开头复制首帧补齐，偏晚时裁掉开头并重置时间戳；无偏移时为空。 */
    static String alignFilter(long offsetMs) {
        if (offsetMs > 0) {
            return "tpad=start_duration=%s:start_mode=clone,".formatted(seconds(offsetMs));
        }
        if (offsetMs < 0) {
            return "trim=start=%s,setpts=PTS-STARTPTS,".formatted(seconds(-offsetMs));
        }
        return "";
    }

    /** 秒数（三位小数）。 */
    static String seconds(long ms) {
        return String.format(Locale.ROOT, "%.3f", Math.max(0, ms) / 1000.0);
    }

    private static List<String> videoEncoding() {
        return List.of(
                "-r",
                String.valueOf(FPS),
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "20",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart");
    }

    private static List<AvatarClip> clipsOf(PageSpec spec) {
        return spec.avatar() == null || spec.clips() == null ? List.of() : spec.clips();
    }
}
