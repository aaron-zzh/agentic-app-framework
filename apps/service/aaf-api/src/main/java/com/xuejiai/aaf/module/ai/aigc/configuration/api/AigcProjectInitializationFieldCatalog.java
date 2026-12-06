package com.xuejiai.aaf.module.ai.aigc.configuration.api;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 平台项目初始化基础字段：12 个固定键及其默认标签、类型与开关，蓝图只写差异覆盖项。
 *
 * <p>覆盖规则：只列出的键出现在项目中；覆盖项中出现的属性替换基础值，{@code validation} 整体替换；{@code valueType} 只允许 {@code TEXT} 与
 * {@code TEXTAREA} 互换。
 */
public final class AigcProjectInitializationFieldCatalog {

    private static final Set<String> TEXT_TYPES = Set.of("TEXT", "TEXTAREA");

    private static final Set<String> OVERRIDABLE_KEYS =
            Set.of(
                    "key",
                    "label",
                    "description",
                    "valueType",
                    "required",
                    "aiAssist",
                    "affectsStructure",
                    "orderNo",
                    "validation");

    private static final Map<String, AigcProjectInitializationSpec.FieldSpec> BASE_FIELDS =
            baseFields();

    private AigcProjectInitializationFieldCatalog() {}

    public static Set<String> fieldKeys() {
        return BASE_FIELDS.keySet();
    }

    public static AigcProjectInitializationSpec.FieldSpec base(String key) {
        var field = BASE_FIELDS.get(key);
        if (field == null) {
            throw new IllegalArgumentException("未知项目初始化字段: " + key);
        }
        return field;
    }

    /** 基础字段叠加蓝图覆盖项；键未知、valueType 不兼容时抛 IllegalArgumentException。 */
    public static AigcProjectInitializationSpec.FieldSpec resolve(
            String key, Map<String, Object> overrides) {
        var base = base(key);
        var values = overrides == null ? Map.<String, Object>of() : overrides;
        for (var attribute : values.keySet()) {
            if (!OVERRIDABLE_KEYS.contains(attribute)) {
                throw new IllegalArgumentException(
                        "项目初始化字段不支持覆盖属性: %s.%s".formatted(key, attribute));
            }
        }
        var valueType = text(values, "valueType", base.valueType());
        if (!valueType.equals(base.valueType())
                && !(TEXT_TYPES.contains(valueType) && TEXT_TYPES.contains(base.valueType()))) {
            throw new IllegalArgumentException(
                    "项目初始化字段 valueType 不兼容: %s %s→%s".formatted(key, base.valueType(), valueType));
        }
        return new AigcProjectInitializationSpec.FieldSpec(
                key,
                text(values, "label", base.label()),
                text(values, "description", base.description()),
                valueType,
                bool(values, "required", base.required()),
                bool(values, "aiAssist", base.aiAssist()),
                bool(values, "affectsStructure", base.affectsStructure()),
                integer(values, "orderNo", base.orderNo()),
                validation(values, base.validation()));
    }

    private static String text(Map<String, Object> values, String attribute, String fallback) {
        var value = values.get(attribute);
        return value == null ? fallback : String.valueOf(value);
    }

    private static Boolean bool(Map<String, Object> values, String attribute, Boolean fallback) {
        var value = values.get(attribute);
        if (value == null) {
            return fallback;
        }
        if (!(value instanceof Boolean flag)) {
            throw new IllegalArgumentException("项目初始化字段 " + attribute + " 必须是布尔值");
        }
        return flag;
    }

    private static Integer integer(Map<String, Object> values, String attribute, Integer fallback) {
        var value = values.get(attribute);
        if (value == null) {
            return fallback;
        }
        if (!(value instanceof Number number)) {
            throw new IllegalArgumentException("项目初始化字段 " + attribute + " 必须是整数");
        }
        return number.intValue();
    }

    private static Map<String, Object> validation(
            Map<String, Object> values, Map<String, Object> fallback) {
        var value = values.get("validation");
        if (value == null) {
            return fallback;
        }
        if (!(value instanceof Map<?, ?> raw)) {
            throw new IllegalArgumentException("项目初始化字段 validation 必须是对象");
        }
        var result = new LinkedHashMap<String, Object>();
        raw.forEach((itemKey, itemValue) -> result.put(String.valueOf(itemKey), itemValue));
        return result;
    }

    private static Map<String, AigcProjectInitializationSpec.FieldSpec> baseFields() {
        var fields =
                List.of(
                        field(
                                "description",
                                "项目简介",
                                "项目目标与简要说明",
                                "TEXTAREA",
                                true,
                                true,
                                false,
                                10),
                        field("background", "项目背景", null, "TEXTAREA", false, true, false, 20),
                        field("targetAudience", "目标受众", null, "TEXTAREA", false, true, false, 30),
                        field("requirements", "项目要求", null, "STRING_LIST", false, true, true, 40),
                        field("constraints", "限制条件", null, "STRING_LIST", false, true, false, 50),
                        field("keyFacts", "关键事实", null, "STRING_LIST", false, true, false, 60),
                        field("keyMessages", "关键信息", null, "STRING_LIST", false, true, false, 70),
                        field("styleGuidance", "风格要求", null, "TEXTAREA", false, true, false, 80),
                        field(
                                "successCriteria",
                                "成功标准",
                                null,
                                "STRING_LIST",
                                false,
                                true,
                                false,
                                90),
                        field("deliveryRequirements", "交付要求", null, "JSON", false, true, true, 100),
                        field("locale", "语言地区", null, "TEXT", false, false, false, 110),
                        field(
                                "additionalContext",
                                "补充上下文",
                                null,
                                "TEXTAREA",
                                false,
                                true,
                                false,
                                120));
        var result = new LinkedHashMap<String, AigcProjectInitializationSpec.FieldSpec>();
        fields.forEach(field -> result.put(field.key(), field));
        return java.util.Collections.unmodifiableMap(result);
    }

    private static AigcProjectInitializationSpec.FieldSpec field(
            String key,
            String label,
            String description,
            String valueType,
            boolean required,
            boolean aiAssist,
            boolean affectsStructure,
            int orderNo) {
        return new AigcProjectInitializationSpec.FieldSpec(
                key,
                label,
                description,
                valueType,
                required,
                aiAssist,
                affectsStructure,
                orderNo,
                Map.of());
    }
}
