package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CourseSettingsTest {

    @Test
    @DisplayName("Given 带空白、空串与越界值的设定 When 读取 Then 去空白、省略空值并限定时长与语速")
    void should_sanitize_when_values_out_of_range() {
        // 准备参数
        var raw = new HashMap<String, Object>();
        raw.put("audience", "  初中生 ");
        raw.put("style", "   ");
        raw.put("pageSeconds", 5);
        raw.put("rate", 3.5);
        raw.put("voice", null);

        // 调用
        var course = CourseSettings.of(raw);

        // 断言
        assertThat(course.audience()).isEqualTo("初中生");
        assertThat(course.style()).isNull();
        assertThat(course.pageSeconds()).isEqualTo(CourseSettings.MIN_PAGE_SECONDS);
        assertThat(course.rate()).isEqualTo(SdocMediaService.MAX_RATE);
        assertThat(course.toMap())
                .containsOnlyKeys("audience", "pageSeconds", "rate")
                .containsEntry("pageSeconds", 10);
    }

    @Test
    @DisplayName("Given 超过 500 字的其他要求 When 读取 Then 截断到 500 字")
    void should_truncate_instruction_when_too_long() {
        var course = CourseSettings.of(Map.of("instruction", "讲".repeat(600)));

        assertThat(course.instruction()).hasSize(CourseSettings.MAX_INSTRUCTION_LENGTH);
    }

    @Test
    @DisplayName("Given 不是 Map When 读取 Then 为空设定，单页时长取默认 40 秒")
    void should_return_empty_when_not_map() {
        var course = CourseSettings.of("x");

        assertThat(course.isEmpty()).isTrue();
        assertThat(course.pageSecondsOrDefault()).isEqualTo(40);
        assertThat(course.promptBlock()).isEmpty();
    }

    @Test
    @DisplayName("Given 演示快照根单元有 data.course When 读取快照 Then 取到根单元的设定")
    void should_read_root_course_when_snapshot_has_course() {
        // 准备参数
        Map<String, Object> snapshot =
                Map.of(
                        "content",
                        Map.of(
                                "root",
                                "r",
                                "units",
                                Map.of(
                                        "r",
                                        Map.of(
                                                "id",
                                                "r",
                                                "semantic",
                                                "section",
                                                "data",
                                                Map.of(
                                                        "title",
                                                        "课",
                                                        "course",
                                                        Map.of(
                                                                "digitalHumanId",
                                                                "12",
                                                                "pageSeconds",
                                                                30.0)),
                                                "children",
                                                List.of()))));

        // 调用
        var course = CourseSettings.read(snapshot);

        // 断言
        assertThat(course.digitalHumanId()).isEqualTo("12");
        assertThat(course.pageSeconds()).isEqualTo(30);
    }

    @Test
    @DisplayName("Given 快照没有内容根 When 读取快照 Then 为空设定")
    void should_return_empty_when_snapshot_has_no_root() {
        assertThat(CourseSettings.read(Map.of()).isEmpty()).isTrue();
    }

    @Test
    @DisplayName("Given 设了受众、时长、风格、其他要求、音色并开启数字人 When 生成段落 Then 按固定格式只含讲稿相关字段，不含数字人开关")
    void should_build_prompt_block_when_fields_present() {
        var course = new CourseSettings("初中生", 40, "轻松口语", "12", "longxiaochun", 1.2, "多举例", true);

        assertThat(course.promptBlock()).isEqualTo("课程设定：受众：初中生；单页目标时长约 40 秒；风格：轻松口语；其他要求：多举例。");
    }

    @Test
    @DisplayName("Given 只设了时长 When 生成段落 Then 只含时长")
    void should_build_partial_prompt_block_when_only_seconds() {
        assertThat(new CourseSettings(null, 60, null, null, null, null, null, null).promptBlock())
                .isEqualTo("课程设定：单页目标时长约 60 秒。");
    }

    @Test
    @DisplayName("Given 数字人开关为 true 或 false When 读取 Then true 写入 avatarEnabled，false 视为未设（默认关闭）")
    void should_keep_avatar_enabled_only_when_true() {
        var on = CourseSettings.of(Map.of("avatarEnabled", true));
        var off = CourseSettings.of(Map.of("avatarEnabled", false, "audience", "初中生"));

        assertThat(on.avatarOn()).isTrue();
        assertThat(on.toMap()).containsEntry("avatarEnabled", true);
        assertThat(off.avatarOn()).isFalse();
        assertThat(off.toMap()).doesNotContainKey("avatarEnabled");
        assertThat(CourseSettings.EMPTY.avatarOn()).isFalse();
    }
}
