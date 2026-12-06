package com.xuejiai.aaf.module.ai.aigc.configuration.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AigcProjectInitializationFieldCatalogTest {

    @Test
    @DisplayName("Given 只写键 When 解析字段 Then 取平台基础值")
    void should_use_base_values_when_only_key_given() {
        // 调用
        var field =
                AigcProjectInitializationFieldCatalog.resolve(
                        "requirements", Map.of("key", "requirements"));

        // 断言
        assertThat(field).isEqualTo(AigcProjectInitializationFieldCatalog.base("requirements"));
        assertThat(field.label()).isEqualTo("项目要求");
        assertThat(field.valueType()).isEqualTo("STRING_LIST");
        assertThat(field.aiAssist()).isTrue();
        assertThat(field.affectsStructure()).isTrue();
        assertThat(field.orderNo()).isEqualTo(40);
    }

    @Test
    @DisplayName("Given 覆盖项 When 解析字段 Then 覆盖属性替换基础值且未覆盖属性保留")
    void should_override_attributes_when_overrides_given() {
        // 调用
        var field =
                AigcProjectInitializationFieldCatalog.resolve(
                        "targetAudience",
                        Map.of(
                                "label",
                                "目标客户",
                                "description",
                                "谁会买",
                                "required",
                                true,
                                "aiAssist",
                                false,
                                "orderNo",
                                25));

        // 断言
        assertThat(field.label()).isEqualTo("目标客户");
        assertThat(field.description()).isEqualTo("谁会买");
        assertThat(field.required()).isTrue();
        assertThat(field.aiAssist()).isFalse();
        assertThat(field.orderNo()).isEqualTo(25);
        assertThat(field.valueType()).isEqualTo("TEXTAREA");
    }

    @Test
    @DisplayName("Given validation 覆盖 When 解析字段 Then 整体替换不做深合并")
    void should_replace_validation_as_whole() {
        // 准备参数
        var validation =
                Map.<String, Object>of("selects", List.of(Map.of("key", "styleSnippetId")));

        // 调用
        var field =
                AigcProjectInitializationFieldCatalog.resolve(
                        "deliveryRequirements", Map.of("validation", validation));

        // 断言
        assertThat(field.validation()).isEqualTo(validation);
    }

    @Test
    @DisplayName("Given TEXTAREA 基础字段 When 覆盖为 TEXT Then 允许")
    void should_allow_text_textarea_switch() {
        // 调用
        var field =
                AigcProjectInitializationFieldCatalog.resolve(
                        "styleGuidance", Map.of("valueType", "TEXT"));

        // 断言
        assertThat(field.valueType()).isEqualTo("TEXT");
    }

    @Test
    @DisplayName("Given STRING_LIST 基础字段 When 覆盖为 TEXT Then 拒绝")
    void should_reject_incompatible_value_type() {
        assertThatThrownBy(
                        () ->
                                AigcProjectInitializationFieldCatalog.resolve(
                                        "keyFacts", Map.of("valueType", "TEXT")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("valueType");
    }

    @Test
    @DisplayName("Given 未知键或未知覆盖属性 When 解析字段 Then 拒绝")
    void should_reject_unknown_key_or_attribute() {
        assertThatThrownBy(() -> AigcProjectInitializationFieldCatalog.resolve("topic", Map.of()))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(
                        () ->
                                AigcProjectInitializationFieldCatalog.resolve(
                                        "description", Map.of("lable", "简介")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("lable");
    }

    @Test
    @DisplayName("Given 平台基础字段 When 读取键集合 Then 为 12 个固定键")
    void should_expose_twelve_field_keys() {
        assertThat(AigcProjectInitializationFieldCatalog.fieldKeys())
                .hasSize(12)
                .isEqualTo(AigcProjectInitializationSpec.supportedFieldKeys());
    }
}
