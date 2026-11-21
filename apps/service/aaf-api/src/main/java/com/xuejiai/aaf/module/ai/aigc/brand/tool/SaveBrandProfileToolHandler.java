package com.xuejiai.aaf.module.ai.aigc.brand.tool;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.crud.definition.Patch;
import com.xuejiai.aaf.framework.intelligent.agent.port.ContextAwareToolHandler;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocation;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocationResult;
import com.xuejiai.aaf.framework.security.PermissionExecutionService;
import com.xuejiai.aaf.module.ai.aigc.brand.enums.AigcBrandProfileKind;
import com.xuejiai.aaf.module.ai.aigc.brand.service.AigcBrandProfileService;
import com.xuejiai.aaf.module.ai.aigc.brand.vo.AigcBrandProfileCreateDTO;
import com.xuejiai.aaf.module.ai.aigc.brand.vo.AigcBrandProfileUpdateDTO;
import com.xuejiai.aaf.module.ai.aigc.brand.vo.AigcBrandProfileVO;

import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * 创建或更新品牌/IP 稳定身份（名称、类型、行业）。
 *
 * <p>不传 profileId 时创建身份；传 profileId 时按乐观锁 expectedVersion 局部更新。状态与当前发布版本不经本工具修改， 版本内容通过 {@code
 * aigc.brand.version.draft} 起草。权限、归属与工作区由 CRUD 安全管线按调用用户校验。
 */
@Component
public final class SaveBrandProfileToolHandler implements ContextAwareToolHandler {

    public static final String TOOL_NAME = "aigc.brand.profile.save";

    private static final String PROFILE_ID = "profileId";
    private static final String EXPECTED_VERSION = "expectedVersion";
    private static final String NAME = "name";
    private static final String KIND = "kind";
    private static final String INDUSTRY = "industry";

    /** 新建身份的默认状态，与品牌页一致。 */
    private static final String ACTIVE_STATUS = "active";

    private static final List<String> KIND_CODES =
            Arrays.stream(AigcBrandProfileKind.values())
                    .map(AigcBrandProfileKind::getCode)
                    .toList();

    private final AigcBrandProfileService profileService;
    private final PermissionExecutionService permissionExecutionService;

    public SaveBrandProfileToolHandler(
            AigcBrandProfileService profileService,
            PermissionExecutionService permissionExecutionService) {
        this.profileService = Objects.requireNonNull(profileService, "profileService 不能为空");
        this.permissionExecutionService =
                Objects.requireNonNull(
                        permissionExecutionService, "permissionExecutionService 不能为空");
    }

    @Override
    public String toolName() {
        return TOOL_NAME;
    }

    @Override
    public String description() {
        return "创建或更新品牌/IP 身份（名称、类型、行业）。不传 profileId 时新建，name 与 kind 必填；"
                + "传 profileId 时只更新传入的字段，且必须带 aigc.brand.profile.read 返回的 profile.version 作为 expectedVersion。"
                + "kind 取值：enterprise 企业品牌、sub_brand 子品牌、product_line 产品线、personal_ip 个人 IP。"
                + "调用前须向用户复述将保存的内容并取得确认；不修改版本内容，也不发布。";
    }

    @Override
    public String displayName() {
        return "保存品牌身份";
    }

    @Override
    public boolean reversible() {
        return true;
    }

    @Override
    public boolean requireConfirm() {
        return true;
    }

    @Override
    public Map<String, Object> inputSchema() {
        return Map.of(
                "type",
                "object",
                "additionalProperties",
                false,
                "properties",
                Map.of(
                        PROFILE_ID,
                        Map.of("type", "integer", "minimum", 1, "description", "要更新的品牌 ID；新建时不传"),
                        EXPECTED_VERSION,
                        Map.of(
                                "type",
                                "integer",
                                "minimum",
                                0,
                                "description",
                                "更新时必填：aigc.brand.profile.read 返回的 profile.version"),
                        NAME,
                        Map.of(
                                "type",
                                "string",
                                "minLength",
                                1,
                                "maxLength",
                                BrandToolSupport.NAME_MAX,
                                "description",
                                "品牌/IP 名称；新建时必填"),
                        KIND,
                        Map.of("type", "string", "enum", KIND_CODES, "description", "品牌类型；新建时必填"),
                        INDUSTRY,
                        Map.of(
                                "type",
                                "string",
                                "maxLength",
                                BrandToolSupport.INDUSTRY_MAX,
                                "description",
                                "所属行业，可选；更新时传空字符串表示清空")));
    }

    @Override
    public Mono<ToolInvocationResult> invoke(ToolInvocation invocation) {
        Objects.requireNonNull(invocation, "invocation 不能为空");
        return Mono.fromCallable(() -> save(invocation)).subscribeOn(Schedulers.boundedElastic());
    }

    private ToolInvocationResult save(ToolInvocation invocation) {
        var arguments = invocation.arguments();
        BrandToolSupport.requireKnownArguments(
                arguments, Set.of(PROFILE_ID, EXPECTED_VERSION, NAME, KIND, INDUSTRY), TOOL_NAME);
        var profileId = BrandToolSupport.optionalPositiveLong(arguments, PROFILE_ID);
        var expectedVersion = BrandToolSupport.optionalNonNegativeInt(arguments, EXPECTED_VERSION);
        var name = BrandToolSupport.optionalText(arguments, NAME, BrandToolSupport.NAME_MAX);
        var kind = kind(arguments);
        var industry =
                BrandToolSupport.optionalText(arguments, INDUSTRY, BrandToolSupport.INDUSTRY_MAX);
        if (name != null && name.isEmpty()) {
            throw new IllegalArgumentException(NAME + " 不能为空");
        }
        var scope = BrandToolSupport.scope(invocation, TOOL_NAME);
        final AigcBrandProfileVO saved;
        final boolean created;
        if (profileId == null) {
            if (expectedVersion != null) {
                throw new IllegalArgumentException("新建品牌时不接受 " + EXPECTED_VERSION);
            }
            if (name == null || kind == null) {
                throw new IllegalArgumentException("新建品牌时 name 与 kind 必填");
            }
            var request =
                    new AigcBrandProfileCreateDTO(name, kind, blankToNull(industry), ACTIVE_STATUS);
            saved =
                    BrandToolSupport.runAsCaller(
                            permissionExecutionService,
                            scope,
                            TOOL_NAME,
                            () -> profileService.create(request));
            created = true;
        } else {
            if (expectedVersion == null) {
                throw new IllegalArgumentException("更新品牌时必须提供 " + EXPECTED_VERSION);
            }
            if (name == null && kind == null && industry == null) {
                throw new IllegalArgumentException("更新品牌时至少提供 name、kind、industry 之一");
            }
            var request =
                    new AigcBrandProfileUpdateDTO(
                            name == null ? Patch.absent() : Patch.value(name),
                            kind == null ? Patch.absent() : Patch.value(kind),
                            industryPatch(industry),
                            Patch.absent(),
                            Patch.absent(),
                            expectedVersion);
            saved =
                    BrandToolSupport.runAsCaller(
                            permissionExecutionService,
                            scope,
                            TOOL_NAME,
                            () -> profileService.update(profileId, request));
            created = false;
        }
        var output = new LinkedHashMap<String, Object>();
        output.put("created", created);
        output.put("id", saved.id());
        output.put("version", saved.version());
        output.put("name", saved.name());
        output.put("kind", saved.kind());
        output.put("industry", saved.industry());
        output.put("status", saved.status());
        output.put("currentVersionId", saved.currentVersionId());
        var metadata = new LinkedHashMap<String, Object>();
        metadata.put("artifactType", "BRAND_PROFILE");
        metadata.put("artifactId", saved.id());
        metadata.put("reversible", true);
        return new ToolInvocationResult(JsonUtils.toJsonString(output), metadata);
    }

    private static String kind(Map<String, Object> arguments) {
        var kind = BrandToolSupport.optionalText(arguments, KIND, 32);
        if (kind != null && !KIND_CODES.contains(kind)) {
            throw new IllegalArgumentException(KIND + " 只能取 " + KIND_CODES);
        }
        return kind;
    }

    private static Patch<String> industryPatch(String industry) {
        if (industry == null) {
            return Patch.absent();
        }
        return industry.isEmpty() ? Patch.nullValue() : Patch.value(industry);
    }

    private static String blankToNull(String value) {
        return value == null || value.isEmpty() ? null : value;
    }
}
