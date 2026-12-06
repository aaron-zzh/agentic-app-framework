package com.xuejiai.aaf.module.ai.aigc.configuration.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.module.ai.aigc.configuration.domain.AigcProjectBlueprint;

class AigcCatalogBlueprintCompilerTest {

    private final AigcCatalogBlueprintCompiler compiler = new AigcCatalogBlueprintCompiler();

    @Test
    @DisplayName("Given 压缩写法初始化字段 When 编译 Then 得到叠加基础值的完整字段")
    void should_compile_compressed_fields_to_full_specs() {
        // 准备参数
        var blueprint =
                blueprint(
                        Map.of(
                                "fields",
                                List.of(
                                        Map.of("key", "description", "label", "形象描述"),
                                        Map.of("key", "locale"))));

        // 调用
        var initialization = compiler.compileProjectInitialization(blueprint);

        // 断言
        assertThat(initialization.fields()).hasSize(2);
        var description = initialization.fields().getFirst();
        assertThat(description.label()).isEqualTo("形象描述");
        assertThat(description.valueType()).isEqualTo("TEXTAREA");
        assertThat(description.required()).isTrue();
        assertThat(description.orderNo()).isEqualTo(10);
        assertThat(initialization.fields().get(1).label()).isEqualTo("语言地区");
        assertThat(initialization.documents()).isEmpty();
    }

    @Test
    @DisplayName("Given 初始化字段键重复或缺失 When 编译 Then 抛配置不兼容")
    void should_reject_duplicate_or_missing_key() {
        assertThatThrownBy(
                        () ->
                                compiler.compileProjectInitialization(
                                        blueprint(
                                                Map.of(
                                                        "fields",
                                                        List.of(
                                                                Map.of("key", "locale"),
                                                                Map.of("key", "locale"))))))
                .isInstanceOf(BusinessException.class);
        assertThatThrownBy(
                        () ->
                                compiler.compileProjectInitialization(
                                        blueprint(
                                                Map.of(
                                                        "fields",
                                                        List.of(Map.of("label", "无键字段"))))))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("Given 清单省略 reviewMode When 编译 Then 按项目级 reviewRequired 推导")
    void should_default_review_mode_by_review_required() {
        // 调用
        var reviewed = compiler.compile(deliveryBlueprint(true, null));
        var unreviewed = compiler.compile(deliveryBlueprint(false, null));

        // 断言
        assertThat(reviewed.deliverableSets().getFirst().reviewMode()).isEqualTo("PROJECT");
        assertThat(unreviewed.deliverableSets().getFirst().reviewMode()).isEqualTo("NONE");
        compiler.validateForPublish(reviewed);
        compiler.validateForPublish(unreviewed);
    }

    @Test
    @DisplayName("Given reviewRequired=false 但清单要求 PROJECT 审核 When 发布校验 Then 拒绝")
    void should_reject_project_review_mode_when_review_not_required() {
        // 准备参数
        var definition = compiler.compile(deliveryBlueprint(false, "PROJECT"));

        // 调用 + 断言
        assertThatThrownBy(() -> compiler.validateForPublish(definition))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("reviewRequired=false");
    }

    @Test
    @DisplayName("Given 非法 reviewMode When 发布校验 Then 拒绝")
    void should_reject_unknown_review_mode() {
        // 准备参数
        var definition = compiler.compile(deliveryBlueprint(true, "MANUAL"));

        // 调用 + 断言
        assertThatThrownBy(() -> compiler.validateForPublish(definition))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("reviewMode");
    }

    private AigcProjectBlueprint deliveryBlueprint(boolean reviewRequired, String reviewMode) {
        var blueprint = blueprint(Map.of());
        blueprint.setSlotTemplateSpec(
                Map.of(
                        "slotTemplates",
                        List.of(
                                Map.of(
                                        "templateKey", "package",
                                        "stableKeyPattern", "package",
                                        "objectType", "deliverable_set",
                                        "semanticRole", "DELIVERABLE",
                                        "outputContract", "COMPOSITE_MANIFEST"))));
        var set = new java.util.HashMap<String, Object>();
        set.put("setTemplateKey", "package");
        if (reviewMode != null) {
            set.put("reviewMode", reviewMode);
        }
        blueprint.setDeliverableSpec(Map.of("sets", List.of(set)));
        blueprint.setProcessPolicy(Map.of("reviewRequired", reviewRequired));
        return blueprint;
    }

    private AigcProjectBlueprint blueprint(Map<String, Object> projectInitialization) {
        var blueprint = new AigcProjectBlueprint();
        blueprint.setProjectTypeCode("social");
        blueprint.setBlueprintVersion("1.0.0");
        blueprint.setProductionMode("standard");
        blueprint.setProjectInitialization(projectInitialization);
        return blueprint;
    }
}
