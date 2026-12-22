package com.xuejiai.aaf.module.sdoc.media;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 课程设定（AAF-144 #14414）：存在演示内容根单元的 {@code data.course}，导入新建演示时填写；讲稿、配音、数字人任务读取。
 *
 * <p>也是 GraphQL {@code SdocCourseSettingsInput} 的绑定类型。各字段为空表示未设；{@link #sanitized()}
 * 去空白、截断、限定范围，{@link #toMap()} 只含已设的字段。
 *
 * @param audience 受众，如「初中生」
 * @param pageSeconds 单页目标时长（秒），{@value #MIN_PAGE_SECONDS}～{@value #MAX_PAGE_SECONDS}；未设时按 {@value
 *     #DEFAULT_PAGE_SECONDS}
 * @param style 风格，如「轻松口语」
 * @param digitalHumanId 讲解数字人 id
 * @param voice 配音音色
 * @param rate 配音语速 0.5～2.0；未设时 1.0
 * @param instruction 其他要求，至多 {@value #MAX_INSTRUCTION_LENGTH} 字
 * @param avatarEnabled 生成数字人（12-20，按需、默认关闭）：只有为 true 时「生成课程」串联数字人、导出叠加数字人，界面才显示数字人；不进 {@link
 *     #promptBlock()}，不影响讲稿哈希
 */
public record CourseSettings(
        String audience,
        Integer pageSeconds,
        String style,
        String digitalHumanId,
        String voice,
        Double rate,
        String instruction,
        Boolean avatarEnabled) {

    static final String KEY = "course";
    static final int DEFAULT_PAGE_SECONDS = 40;
    static final int MIN_PAGE_SECONDS = 10;
    static final int MAX_PAGE_SECONDS = 600;
    static final double DEFAULT_RATE = 1.0;
    static final int MAX_TEXT_LENGTH = 100;
    static final int MAX_INSTRUCTION_LENGTH = 500;

    /** 未设任何字段。 */
    public static final CourseSettings EMPTY =
            new CourseSettings(null, null, null, null, null, null, null, null);

    /** 规范化：去空白、空串为空、文本截断、时长与语速限定在范围内。 */
    public CourseSettings sanitized() {
        return new CourseSettings(
                text(audience, MAX_TEXT_LENGTH),
                pageSeconds == null
                        ? null
                        : Math.clamp(pageSeconds, MIN_PAGE_SECONDS, MAX_PAGE_SECONDS),
                text(style, MAX_TEXT_LENGTH),
                text(digitalHumanId, MAX_TEXT_LENGTH),
                text(voice, MAX_TEXT_LENGTH),
                rate == null || rate.isNaN()
                        ? null
                        : Math.clamp(rate, SdocMediaService.MIN_RATE, SdocMediaService.MAX_RATE),
                text(instruction, MAX_INSTRUCTION_LENGTH),
                Boolean.TRUE.equals(avatarEnabled) ? Boolean.TRUE : null);
    }

    /** 从 Map（文档 data.course 或任务输入）读出并规范化；不是 Map 时为 {@link #EMPTY}。 */
    public static CourseSettings of(Object value) {
        if (!(value instanceof Map<?, ?> map)) {
            return EMPTY;
        }
        return new CourseSettings(
                        stringOf(map.get("audience")),
                        map.get("pageSeconds") instanceof Number seconds
                                ? (int) Math.round(seconds.doubleValue())
                                : null,
                        stringOf(map.get("style")),
                        stringOf(map.get("digitalHumanId")),
                        stringOf(map.get("voice")),
                        map.get("rate") instanceof Number rate ? rate.doubleValue() : null,
                        stringOf(map.get("instruction")),
                        Boolean.TRUE.equals(map.get("avatarEnabled")))
                .sanitized();
    }

    /** 演示快照中的课程设定：内容根单元的 {@code data.course}；没有时为 {@link #EMPTY}。 */
    public static CourseSettings read(Map<String, Object> snapshot) {
        if (!(snapshot.get("content") instanceof Map<?, ?> content)
                || !(content.get("root") instanceof String root)) {
            return EMPTY;
        }
        return of(PresentationPages.dataOf(PresentationPages.unitsOf(snapshot).get(root)).get(KEY));
    }

    /** 是否未设任何字段。 */
    public boolean isEmpty() {
        return toMap().isEmpty();
    }

    /** 是否生成数字人（默认关闭）。 */
    public boolean avatarOn() {
        return Boolean.TRUE.equals(avatarEnabled);
    }

    /** 单页目标时长；未设时为默认值。 */
    public int pageSecondsOrDefault() {
        return pageSeconds == null ? DEFAULT_PAGE_SECONDS : pageSeconds;
    }

    /** 已设的字段，按固定顺序（写入文档、参与哈希）。 */
    public Map<String, Object> toMap() {
        var map = new LinkedHashMap<String, Object>();
        map.put("audience", audience);
        map.put("pageSeconds", pageSeconds);
        map.put("style", style);
        map.put("digitalHumanId", digitalHumanId);
        map.put("voice", voice);
        map.put("rate", rate);
        map.put("instruction", instruction);
        map.put("avatarEnabled", avatarEnabled);
        map.values().removeIf(value -> value == null);
        return map;
    }

    /**
     * 交给讲稿、大纲技能的「课程设定」段落，固定格式，只含已设的受众、单页时长、风格与其他要求：{@code 课程设定：受众：初中生；单页目标时长约 40
     * 秒；风格：轻松口语；其他要求：…。}；都未设时为空串。
     */
    public String promptBlock() {
        var parts = new ArrayList<String>();
        if (audience != null) {
            parts.add("受众：" + audience);
        }
        if (pageSeconds != null) {
            parts.add("单页目标时长约 " + pageSeconds + " 秒");
        }
        if (style != null) {
            parts.add("风格：" + style);
        }
        if (instruction != null) {
            parts.add("其他要求：" + instruction);
        }
        return parts.isEmpty() ? "" : "课程设定：" + String.join("；", parts) + "。";
    }

    /** 去空白后截断到 max 个字符（按码点）；空串为空。 */
    private static String text(String value, int max) {
        if (value == null || value.isBlank()) {
            return null;
        }
        var trimmed = value.strip();
        return trimmed.codePointCount(0, trimmed.length()) <= max
                ? trimmed
                : trimmed.substring(0, trimmed.offsetByCodePoints(0, max));
    }

    private static String stringOf(Object value) {
        return value == null ? null : value.toString();
    }
}
