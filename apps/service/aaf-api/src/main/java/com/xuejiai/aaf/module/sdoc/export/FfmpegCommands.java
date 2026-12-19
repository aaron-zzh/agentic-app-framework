package com.xuejiai.aaf.module.sdoc.export;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Frame;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;

/**
 * ffmpeg 参数组装（AAF-144 #14407），只拼参数不执行；在任务临时目录中运行，文件一律用相对文件名（避免 Windows 盘符的冒号在滤镜参数中被当作分隔符）。
 *
 * <p>每页一个片段：背景静图 {@code -loop 1} + 配音（没有时 {@code anullsrc} 静音）+ 数字人段（{@code -itsoffset}
 * 对齐起点，缩放裁成正方形后用 {@code geq} 生成圆形 alpha，按时间 {@code overlay}）+ 可选 ASS 字幕 → H.264 + AAC、30 fps、{@code
 * yuv420p}。各片段编码参数一致，最后用 concat 分离器 {@code -c copy} 拼接并 {@code +faststart}。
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
     */
    record AvatarClip(String file, long startMs, long endMs) {}

    /**
     * 一页片段的输入。
     *
     * @param background 背景 PNG 文件名（已是输出尺寸）
     * @param audio 整页配音文件名；为空时静音
     * @param durationMs 片段时长
     * @param output 输出尺寸
     * @param avatar 数字人正方形区域（输出坐标）；没有数字人段时忽略
     * @param clips 数字人段；为空时不叠加
     * @param subtitles ASS 文件名；为空时不烧录
     * @param target 输出文件名
     */
    record PageSpec(
            String background,
            String audio,
            long durationMs,
            Size output,
            Frame avatar,
            List<AvatarClip> clips,
            String subtitles,
            String target) {}

    /** 一页片段的完整命令（含可执行文件）。 */
    static List<String> page(String ffmpeg, PageSpec spec) {
        var args =
                new ArrayList<String>(
                        List.of(ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "warning", "-y"));
        args.addAll(
                List.of("-loop", "1", "-framerate", String.valueOf(FPS), "-i", spec.background()));
        if (spec.audio() != null) {
            args.addAll(List.of("-i", spec.audio()));
        } else {
            args.addAll(
                    List.of("-f", "lavfi", "-i", "anullsrc=r=%d:cl=stereo".formatted(AUDIO_RATE)));
        }
        for (var clip : clipsOf(spec)) {
            args.addAll(List.of("-itsoffset", seconds(clip.startMs()), "-i", clip.file()));
        }
        args.addAll(List.of("-filter_complex", filterGraph(spec), "-map", "[v]", "-map", "[a]"));
        args.addAll(List.of("-t", seconds(spec.durationMs())));
        args.addAll(encoding());
        args.add(spec.target());
        return args;
    }

    /** 一页的滤镜图：输出标签 {@code [v]}、{@code [a]}。 */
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
                    .append(
                            "[%d:v]scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d,setsar=1,format=yuva420p,"
                                    .formatted(k + 2, side, side, side, side))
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
        graph.append(
                ";[1:a]aresample=%d,aformat=sample_fmts=fltp:channel_layouts=stereo,apad[a]"
                        .formatted(AUDIO_RATE));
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

    /** 拼接各页片段：流复制，元数据前置。 */
    static List<String> concat(String ffmpeg, String listFile, String target) {
        return List.of(
                ffmpeg,
                "-hide_banner",
                "-nostdin",
                "-loglevel",
                "warning",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                listFile,
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                target);
    }

    /** 检测 ffmpeg 是否可用。 */
    static List<String> version(String ffmpeg) {
        return List.of(ffmpeg, "-hide_banner", "-version");
    }

    /** 秒数（三位小数）。 */
    static String seconds(long ms) {
        return String.format(Locale.ROOT, "%.3f", Math.max(0, ms) / 1000.0);
    }

    private static List<String> encoding() {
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
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-ar",
                String.valueOf(AUDIO_RATE),
                "-ac",
                "2",
                "-movflags",
                "+faststart");
    }

    private static List<AvatarClip> clipsOf(PageSpec spec) {
        return spec.avatar() == null || spec.clips() == null ? List.of() : spec.clips();
    }
}
