package com.xuejiai.aaf.module.sdoc.export;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Frame;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;

/** 导出字幕（ASS / SRT）生成单元测试。 */
class ExportSubtitlesTest {

    @Test
    @DisplayName("Given 毫秒 When 转 ASS 时间 Then 为 H:MM:SS.cc 且百分之一秒向下取整")
    void should_format_ass_time() {
        assertThat(ExportSubtitles.assTime(0)).isEqualTo("0:00:00.00");
        assertThat(ExportSubtitles.assTime(1_239)).isEqualTo("0:00:01.23");
        assertThat(ExportSubtitles.assTime(3_723_456)).isEqualTo("1:02:03.45");
        assertThat(ExportSubtitles.assTime(-5)).isEqualTo("0:00:00.00");
    }

    @Test
    @DisplayName("Given 毫秒 When 转 SRT 时间 Then 为 HH:MM:SS,mmm")
    void should_format_srt_time() {
        assertThat(ExportSubtitles.srtTime(3_723_456)).isEqualTo("01:02:03,456");
    }

    @Test
    @DisplayName("Given 含反斜杠、花括号与换行的文本 When 转义 Then 控制符换全角且换行为 \\N")
    void should_escape_ass_text() {
        assertThat(ExportSubtitles.escapeAss(" a\\b{\\i1}c\r\nd ")).isEqualTo("a＼b｛＼i1｝c\\Nd");
        assertThat(ExportSubtitles.escapeAss(null)).isEmpty();
    }

    @Test
    @DisplayName("Given #rrggbb When 转 ASS 颜色 Then 为 &H00BBGGRR，无效值为白色")
    void should_convert_color() {
        assertThat(ExportSubtitles.assColor("#112233")).isEqualTo("&H00332211");
        assertThat(ExportSubtitles.assColor("red")).isEqualTo("&H00FFFFFF");
        assertThat(ExportSubtitles.assColor(null)).isEqualTo("&H00FFFFFF");
    }

    @Test
    @DisplayName("Given 字幕区域与句子 When 生成 ASS Then 边距取自区域且跳过空句与无效时间")
    void should_build_ass_with_margins() {
        // 准备参数：1920×1080，区域 x=160 y=900 w=1600 h=150
        var style =
                new ExportSubtitles.Style(
                        new Size(1920, 1080), new Frame(160, 900, 1600, 150), 44, "#ffffff");
        var cues =
                List.of(
                        new ExportSubtitles.Cue(0, 1_830, "第一句。"),
                        new ExportSubtitles.Cue(2_000, 2_000, "无效"),
                        new ExportSubtitles.Cue(2_000, 3_000, "  "));

        // 调用
        var ass = ExportSubtitles.ass(cues, style);

        // 断言：MarginL=160、MarginR=160、MarginV=1080-1050=30，底部居中（Alignment 2）
        assertThat(ass).contains("PlayResX: 1920").contains("PlayResY: 1080");
        assertThat(ass).contains(",3,0,2,160,160,30,1");
        assertThat(ass).contains("Dialogue: 0,0:00:00.00,0:00:01.83,Caption,,0,0,0,,第一句。");
        assertThat(ass).doesNotContain("无效");
        assertThat(ass.lines().filter(line -> line.startsWith("Dialogue:")).count()).isEqualTo(1);
    }

    @Test
    @DisplayName("Given 多句 When 生成 SRT Then 按序编号并带时间")
    void should_build_srt() {
        var srt =
                ExportSubtitles.srt(
                        List.of(
                                new ExportSubtitles.Cue(0, 1_000, "甲"),
                                new ExportSubtitles.Cue(61_000, 62_500, "乙")));

        assertThat(srt)
                .isEqualTo(
                        "1\n00:00:00,000 --> 00:00:01,000\n甲\n\n2\n00:01:01,000 --> 00:01:02,500\n乙\n\n");
    }
}
