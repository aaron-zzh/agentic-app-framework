package com.xuejiai.aaf.module.ai.aigc.project.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcConfigurationResolveCommand;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcProjectInitializationSpec;
import com.xuejiai.aaf.module.ai.aigc.configuration.domain.AigcProjectBlueprint;
import com.xuejiai.aaf.module.ai.aigc.configuration.domain.AigcProjectType;
import com.xuejiai.aaf.module.ai.aigc.configuration.repository.AigcChannelSpecRepository;
import com.xuejiai.aaf.module.ai.aigc.configuration.repository.AigcProjectBlueprintRepository;
import com.xuejiai.aaf.module.ai.aigc.configuration.repository.AigcProjectTypeRepository;
import com.xuejiai.aaf.module.ai.aigc.configuration.service.AigcCatalogBlueprintCompiler;
import com.xuejiai.aaf.module.ai.aigc.configuration.service.AigcConfigurationService;
import com.xuejiai.aaf.module.ai.aigc.execution.api.AigcExecutionBindingApi;
import com.xuejiai.aaf.module.ai.aigc.execution.repository.AigcExecutionBindingRepository;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcBlueprintSourceType;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectBlueprintSnapshotPayload;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectSpecification;

import tools.jackson.core.type.TypeReference;

/** 用种子中的真实目录蓝图走 解析 → 规范化 → 校验 全链路，确保目录模板能冻结为项目快照。 */
class CatalogBlueprintSeedSnapshotTest {

    private static final Pattern JSONB_LITERAL =
            Pattern.compile("'(\\{.*?\\})'::jsonb", Pattern.DOTALL);
    private static final Pattern SKELETON_ROW =
            Pattern.compile("\\('([a-z0-9-]+)','[^']*','([a-z_]+)','([a-z_]+)'");

    private final BlueprintSnapshotValidator validator = new BlueprintSnapshotValidator();

    @org.junit.jupiter.api.BeforeAll
    static void useApplicationMapper() {
        JsonUtils.init(
                new com.xuejiai.aaf.framework.config.JacksonAutoConfiguration().jsonMapper());
    }

    @org.junit.jupiter.api.AfterAll
    static void restoreDefaultMapper() {
        JsonUtils.init(tools.jackson.databind.json.JsonMapper.builder().build());
    }

    @Test
    @DisplayName("Given 宣传页蓝图种子 When 解析并校验快照 Then 确认门 pagePlan.adopt 通过校验")
    void should_validate_service_promo_carousel_snapshot() throws IOException {
        // 准备参数
        var blueprint = seedBlueprints().get("service-promo-carousel");

        // 调用
        var snapshot = snapshotOf(blueprint);

        // 断言
        assertThat(snapshot.processPolicy().confirmationGateKeys()).contains("pagePlan.adopt");
        assertThatCode(() -> validator.validate(snapshot)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("Given v17 九个与 v24 两个目录蓝图 When 解析并校验快照 Then 全部通过")
    void should_validate_all_catalog_seed_blueprints() throws IOException {
        // 准备参数
        var blueprints = seedBlueprints();

        // 断言
        assertThat(blueprints)
                .containsOnlyKeys(
                        "new-product-standard",
                        "promotion-standard",
                        "brand-visual-standard",
                        "store-standard",
                        "social-standard",
                        "personal-ip-standard",
                        "narrative-series-short-drama",
                        "ai-blog-standard",
                        "service-promo-carousel",
                        "digital-human-asset-generation",
                        "digital-human-marketing-video");
        for (var entry : blueprints.entrySet()) {
            assertThatCode(() -> validator.validate(snapshotOf(entry.getValue())))
                    .as(entry.getKey())
                    .doesNotThrowAnyException();
        }
    }

    @Test
    @DisplayName("Given 覆盖写法的目录蓝图种子 When 编译初始化字段 Then 与改写前展开的金样逐项一致")
    void should_compile_initialization_fields_equal_to_golden() throws IOException {
        // 准备参数
        var compiler = new AigcCatalogBlueprintCompiler();
        var golden =
                JsonUtils.parseObject(
                        new ClassPathResource("aigc/catalog-blueprint-initialization-golden.json")
                                .getContentAsString(StandardCharsets.UTF_8),
                        new TypeReference<Map<String, AigcProjectInitializationSpec>>() {});
        var blueprints = seedBlueprints();

        // 断言
        assertThat(blueprints.keySet()).containsExactlyInAnyOrderElementsOf(golden.keySet());
        for (var entry : blueprints.entrySet()) {
            var actual = compiler.compile(entry.getValue()).projectInitialization();
            var expected = golden.get(entry.getKey());
            assertThat(actual.fields()).as(entry.getKey()).hasSameSizeAs(expected.fields());
            for (var index = 0; index < expected.fields().size(); index++) {
                assertThat(actual.fields().get(index))
                        .as(entry.getKey() + "." + expected.fields().get(index).key())
                        .isEqualTo(expected.fields().get(index));
            }
            assertThat(actual.documents()).as(entry.getKey()).isEqualTo(expected.documents());
        }
    }

    @Test
    @DisplayName("Given 7 个通用模板 When 编译初始化字段 Then 交付要求为风格下拉且关闭 AI 补全，博客不加风格")
    void should_declare_style_select_for_generic_templates() throws IOException {
        // 准备参数
        var compiler = new AigcCatalogBlueprintCompiler();
        var blueprints = seedBlueprints();

        // 断言
        for (var code :
                List.of(
                        "new-product-standard",
                        "promotion-standard",
                        "brand-visual-standard",
                        "store-standard",
                        "social-standard",
                        "personal-ip-standard",
                        "narrative-series-short-drama")) {
            var field = deliveryRequirements(compiler, blueprints.get(code));
            assertThat(field.aiAssist()).as(code).isFalse();
            assertThat(field.validation().get("selects"))
                    .as(code)
                    .isEqualTo(
                            List.of(
                                    Map.of(
                                            "key", "styleSnippetId",
                                            "label", "视觉风格",
                                            "source", "STYLE_SNIPPET",
                                            "brandRuleKey", "defaultStyleSnippetId")));
        }
        assertThat(deliveryRequirements(compiler, blueprints.get("ai-blog-standard")).validation())
                .isEmpty();
        assertThat(
                        deliveryRequirements(compiler, blueprints.get("service-promo-carousel"))
                                .validation()
                                .get("selects")
                                .toString())
                .contains("default=promo-dark-tech-purple");
    }

    @Test
    @DisplayName("Given 博客蓝图种子 When 编译 Then 无选题与来源槽位，提纲只依赖项目简介，提纲正文封面带默认指令")
    void should_compile_blog_blueprint_without_topic_and_sources() throws IOException {
        // 准备参数
        var definition =
                new AigcCatalogBlueprintCompiler()
                        .compile(seedBlueprints().get("ai-blog-standard"));

        // 断言
        assertThat(definition.slotTemplates())
                .extracting(
                        com.xuejiai.aaf.module.ai.aigc.configuration.api
                                        .AigcBlueprintSlotTemplateSpec
                                ::templateKey)
                .doesNotContain("topic", "sources");
        assertThat(definition.relations())
                .allSatisfy(
                        relation -> assertThat(relation.sourceTemplateKey()).isEqualTo("outline"));
        var outline = action(definition, "outline.generate");
        assertThat(outline.dependencyTemplateKeys()).isEmpty();
        assertThat(outline.requiredContextKeys()).containsExactly("description");
        assertThat(action(definition, "article.draft").dependencyTemplateKeys())
                .containsExactly("outline");
        assertThat(definition.slotTemplates())
                .filteredOn(
                        template ->
                                List.of("outline", "article", "cover")
                                        .contains(template.templateKey()))
                .hasSize(3)
                .allSatisfy(
                        template ->
                                assertThat(template.userInstructionJson()).contains("instruction"));
    }

    @Test
    @DisplayName("Given 通用模板种子 When 编译 Then 合成海报与配音带默认指令，视频不带")
    void should_compile_generic_instructions_for_highlight_and_voiceover() throws IOException {
        // 准备参数
        var definition =
                new AigcCatalogBlueprintCompiler()
                        .compile(seedBlueprints().get("new-product-standard"));

        // 断言
        var byKey =
                definition.slotTemplates().stream()
                        .collect(
                                java.util.stream.Collectors.toMap(
                                        com.xuejiai.aaf.module.ai.aigc.configuration.api
                                                        .AigcBlueprintSlotTemplateSpec
                                                ::templateKey,
                                        java.util.function.Function.identity()));
        assertThat(byKey.get("imageHighlight").userInstructionJson()).contains("instruction");
        assertThat(byKey.get("voiceover").userInstructionJson()).contains("instruction");
        assertThat(byKey.get("video").userInstructionJson()).isNull();
    }

    private com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcBlueprintActionSpec action(
            com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcCatalogBlueprintDefinition
                    definition,
            String actionKey) {
        return definition.actions().stream()
                .filter(candidate -> actionKey.equals(candidate.actionKey()))
                .findFirst()
                .orElseThrow();
    }

    private AigcProjectInitializationSpec.FieldSpec deliveryRequirements(
            AigcCatalogBlueprintCompiler compiler, AigcProjectBlueprint blueprint) {
        return compiler.compile(blueprint).projectInitialization().fields().stream()
                .filter(field -> "deliveryRequirements".equals(field.key()))
                .findFirst()
                .orElseThrow();
    }

    private AigcProjectBlueprintSnapshotPayload snapshotOf(AigcProjectBlueprint blueprint) {
        var projectTypes = mock(AigcProjectTypeRepository.class);
        var blueprints = mock(AigcProjectBlueprintRepository.class);
        var bindings = mock(AigcExecutionBindingApi.class);
        var projectType = new AigcProjectType();
        projectType.setCode(blueprint.getProjectTypeCode());
        projectType.setDefinitionVersion("1.0.0");
        when(projectTypes.findFirstByCodeAndStatusAndDeletedFalseOrderByIdDesc(
                        blueprint.getProjectTypeCode(), "published"))
                .thenReturn(Optional.of(projectType));
        when(blueprints.findByIdAndStatusAndDeletedFalse(eq(1L), eq("published")))
                .thenReturn(Optional.of(blueprint));
        when(bindings.findPublishedBindingVersionId(anyString())).thenReturn(Optional.of(10L));
        var configuration =
                new AigcConfigurationService(
                        projectTypes,
                        blueprints,
                        mock(AigcChannelSpecRepository.class),
                        bindings,
                        new AigcCatalogBlueprintCompiler());
        var resolved =
                configuration.resolve(
                        new AigcConfigurationResolveCommand(
                                blueprint.getProjectTypeCode(), 1L, List.of(), null, List.of()));
        var specification =
                new AigcProjectSpecification(
                        blueprint.getProjectTypeCode(),
                        resolved.projectTypeVersion(),
                        resolved.productionMode(),
                        resolved.channelSpecVersionIds(),
                        resolved.executionBindings(),
                        "项目简介",
                        null,
                        null,
                        List.of(),
                        List.of(),
                        List.of(),
                        List.of(),
                        null,
                        List.of(),
                        null,
                        null,
                        null,
                        List.of());
        var payload =
                new AigcProjectBlueprintSnapshotPayload(
                        AigcBlueprintSourceType.CATALOG,
                        "blueprint:1@1.0.0",
                        specification,
                        resolved.projectInitialization(),
                        resolved.slotTemplates(),
                        resolved.resolvedObjects(),
                        resolved.relations(),
                        resolved.resolvedObjects().stream()
                                .map(
                                        object ->
                                                new AigcProjectBlueprintSnapshotPayload
                                                        .OutputContractSpec(
                                                        object.stableKey(),
                                                        object.outputContract()))
                                .toList(),
                        resolved.actions(),
                        resolved.deliverableSets(),
                        resolved.processPolicy(),
                        2);
        return new BlueprintSnapshotNormalizer(
                        projectTypes,
                        mock(AigcChannelSpecRepository.class),
                        mock(AigcExecutionBindingRepository.class))
                .normalize(payload);
    }

    private Map<String, AigcProjectBlueprint> seedBlueprints() throws IOException {
        var result = new java.util.LinkedHashMap<String, AigcProjectBlueprint>();
        var v17 = seed("db/seed/v17__aigc_content_studio_seed.sql");
        var v17Specs = blueprintSpecs(v17);
        // 第一组是 7 个通用骨架共用的 JSON，元数据取自 FROM (VALUES …)
        var skeletonValues = v17.substring(v17.indexOf("FROM (VALUES"));
        skeletonValues = skeletonValues.substring(0, skeletonValues.indexOf(") AS seed("));
        var rows = SKELETON_ROW.matcher(skeletonValues);
        while (rows.find()) {
            result.put(rows.group(1), blueprint(rows.group(2), rows.group(3), v17Specs.getFirst()));
        }
        result.put("ai-blog-standard", blueprint("blog_content", "standard", v17Specs.get(1)));
        result.put(
                "service-promo-carousel", blueprint("service_promo", "standard", v17Specs.get(2)));
        var v24Specs = blueprintSpecs(seed("db/seed/v24__digital_human_seed.sql"));
        result.put(
                "digital-human-asset-generation",
                blueprint("digital_human_asset", "standard", v24Specs.get(0)));
        result.put(
                "digital-human-marketing-video",
                blueprint("digital_human_video", "standard", v24Specs.get(1)));
        return result;
    }

    private String seed(String path) throws IOException {
        return new ClassPathResource(path).getContentAsString(StandardCharsets.UTF_8);
    }

    /** 每个蓝图按列顺序取 slot/relation/action/deliverable/process/initialization 六段 JSON。 */
    private List<List<Map<String, Object>>> blueprintSpecs(String sql) {
        var literals = new ArrayList<String>();
        var matcher = JSONB_LITERAL.matcher(sql);
        while (matcher.find()) {
            literals.add(matcher.group(1).replace("''", "'"));
        }
        var result = new ArrayList<List<Map<String, Object>>>();
        for (var index = 0; index < literals.size(); index++) {
            if (literals.get(index).startsWith("{\"slotTemplates\"")) {
                result.add(
                        literals.subList(index, index + 6).stream()
                                .map(
                                        json ->
                                                JsonUtils.parseObject(
                                                        json,
                                                        new TypeReference<
                                                                Map<String, Object>>() {}))
                                .toList());
            }
        }
        return result;
    }

    private AigcProjectBlueprint blueprint(
            String projectTypeCode, String productionMode, List<Map<String, Object>> specs) {
        var blueprint = new AigcProjectBlueprint();
        blueprint.setId(1L);
        blueprint.setCode(projectTypeCode);
        blueprint.setProjectTypeCode(projectTypeCode);
        blueprint.setBlueprintVersion("1.0.0");
        blueprint.setProductionMode(productionMode);
        blueprint.setSlotTemplateSpec(specs.get(0));
        blueprint.setRelationSpec(specs.get(1));
        blueprint.setActionSpec(specs.get(2));
        blueprint.setDeliverableSpec(specs.get(3));
        blueprint.setProcessPolicy(specs.get(4));
        blueprint.setProjectInitialization(specs.get(5));
        return blueprint;
    }
}
