package com.xuejiai.aaf.module.sdoc.export;

import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Frame;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;

/**
 * 字幕文件生成（AAF-144 #14407）：烧录用 ASS（每页一个，时间相对本页），不烧录时输出整片 SRT（时间加上页的起点）。
 *
 * <p>一句一条（有 {@code words} 时也按整句显示，不做逐字特效）。ASS 样式：底部居中，左右与下边距取分页视图字幕节点的 frame，字号取字幕节点 {@code
 * style.size}，均按设计尺寸换算到输出尺寸；白字黑边。
 *
 * <p>转义：ASS 中 {@code \}、<code>{</code>、<code>}</code> 会被当作控制符，替换为全角 {@code ＼ ｛ ｝}；换行写为 {@code \N}。
 */
final class ExportSubtitles {

    /** 字幕节点没有字号时的设计字号。 */
    static final int DEFAULT_FONT_SIZE = 44;

    /** 字幕字体：需服务器装有该中文字体，缺失时 libass 经 fontconfig 回退。 */
    static final String FONT_NAME = "Noto Sans CJK SC";

    private static final Pattern HEX_COLOR = Pattern.compile("^#?([0-9a-fA-F]{6})$");

    private ExportSubtitles() {}

    /**
     * 一句字幕。
     *
     * @param startMs 起点（毫秒）
     * @param endMs 终点（毫秒）
     * @param text 文字
     */
    record Cue(long startMs, long endMs, String text) {}

    /**
     * 字幕样式（输出坐标）。
     *
     * @param output 输出尺寸（PlayResX / PlayResY）
     * @param frame 字幕区域；为空时用画面底部默认区域
     * @param fontSize 字号（像素）
     * @param color 文字颜色 {@code #rrggbb}；无效时为白色
     */
    record Style(Size output, Frame frame, int fontSize, String color) {}

    /** 本页的 ASS 字幕文件内容；时间相对本页。 */
    static String ass(List<Cue> cues, Style style) {
        var output = style.output();
        var frame =
                style.frame() != null
                        ? style.frame()
                        : new Frame(
                                output.width() / 12,
                                output.height() * 5 / 6,
                                output.width() * 5 / 6,
                                output.height() / 7);
        var marginL = Math.max(0, frame.x());
        var marginR = Math.max(0, output.width() - frame.x() - frame.w());
        var marginV = Math.max(0, output.height() - frame.y() - frame.h());
        var fontSize = Math.max(8, style.fontSize());
        var outline = Math.max(1, Math.round(fontSize / 16f));
        var out = new StringBuilder();
        out.append("[Script Info]\n")
                .append("ScriptType: v4.00+\n")
                .append("PlayResX: ")
                .append(output.width())
                .append('\n')
                .append("PlayResY: ")
                .append(output.height())
                .append('\n')
                .append("WrapStyle: 0\n")
                .append("ScaledBorderAndShadow: yes\n")
                .append('\n')
                .append("[V4+ Styles]\n")
                .append(
                        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour,"
                                + " Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle,"
                                + " Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n")
                .append("Style: Caption,")
                .append(FONT_NAME)
                .append(',')
                .append(fontSize)
                .append(',')
                .append(assColor(style.color()))
                .append(',')
                .append("&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,")
                .append(outline)
                .append(",0,2,")
                .append(marginL)
                .append(',')
                .append(marginR)
                .append(',')
                .append(marginV)
                .append(",1\n")
                .append('\n')
                .append("[Events]\n")
                .append(
                        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n");
        for (var cue : cues) {
            if (!valid(cue)) {
                continue;
            }
            out.append("Dialogue: 0,")
                    .append(assTime(cue.startMs()))
                    .append(',')
                    .append(assTime(cue.endMs()))
                    .append(",Caption,,0,0,0,,")
                    .append(escapeAss(cue.text()))
                    .append('\n');
        }
        return out.toString();
    }

    /** 整片 SRT 字幕；cues 的时间须已加上页的起点。 */
    static String srt(List<Cue> cues) {
        var out = new StringBuilder();
        var n = 0;
        for (var cue : cues) {
            if (!valid(cue)) {
                continue;
            }
            out.append(++n)
                    .append('\n')
                    .append(srtTime(cue.startMs()))
                    .append(" --> ")
                    .append(srtTime(cue.endMs()))
                    .append('\n')
                    .append(cue.text().strip().replace("\r", ""))
                    .append("\n\n");
        }
        return out.toString();
    }

    /** ASS 时间 {@code H:MM:SS.cc}（百分之一秒，向下取整）。 */
    static String assTime(long ms) {
        var value = Math.max(0, ms);
        var cs = value / 10 % 100;
        var s = value / 1000 % 60;
        var m = value / 60_000 % 60;
        var h = value / 3_600_000;
        return String.format(Locale.ROOT, "%d:%02d:%02d.%02d", h, m, s, cs);
    }

    /** SRT 时间 {@code HH:MM:SS,mmm}。 */
    static String srtTime(long ms) {
        var value = Math.max(0, ms);
        return String.format(
                Locale.ROOT,
                "%02d:%02d:%02d,%03d",
                value / 3_600_000,
                value / 60_000 % 60,
                value / 1000 % 60,
                value % 1000);
    }

    /** ASS 文本转义：控制符换全角，换行为 {@code \N}，去掉回车。 */
    static String escapeAss(String text) {
        if (text == null) {
            return "";
        }
        return text.strip()
                .replace("\r", "")
                .replace("\\", "＼")
                .replace("{", "｛")
                .replace("}", "｝")
                .replace("\n", "\\N");
    }

    /** {@code #rrggbb} 转为 ASS 的 {@code &H00BBGGRR}；无效时为白色。 */
    static String assColor(String color) {
        var matcher = color == null ? null : HEX_COLOR.matcher(color.trim());
        if (matcher == null || !matcher.matches()) {
            return "&H00FFFFFF";
        }
        var hex = matcher.group(1).toUpperCase(Locale.ROOT);
        return "&H00" + hex.substring(4, 6) + hex.substring(2, 4) + hex.substring(0, 2);
    }

    private static boolean valid(Cue cue) {
        return cue != null
                && cue.text() != null
                && !cue.text().isBlank()
                && cue.endMs() > cue.startMs();
    }
}
