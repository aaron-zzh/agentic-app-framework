package com.xuejiai.aaf.module.ai.aigc.brand.tool;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.intelligent.agent.port.ContextAwareToolHandler;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocation;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocationResult;
import com.xuejiai.aaf.framework.security.PermissionExecutionService;
import com.xuejiai.aaf.module.ai.aigc.brand.service.AigcBrandProfileService;
import com.xuejiai.aaf.module.ai.aigc.brand.vo.AigcBrandProfileVersionVO;
import com.xuejiai.aaf.module.document.api.DocumentVersionApi;
import com.xuejiai.aaf.module.document.api.DocumentVersionApi.DocumentVersionView;

import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * 读取一个品牌/IP 身份及其全部版本（含草稿）的字段、规则与关联文档标题。
 *
 * <p>传入 {@code versionId} 时额外返回该版本（含草稿）关联文档的正文，正文按调用用户的文档访问权校验并逐份限长。 品牌可见性与归属由 CRUD
 * 安全管线校验，不存在与无权访问同样报资源不存在。
 */
@Component
public final class ReadBrandProfileToolHandler implements ContextAwareToolHandler {

    public static final String TOOL_NAME = "aigc.brand.profile.read";

    private static final String PROFILE_ID = "profileId";
    private static final String VERSION_ID = "versionId";

    /** 单份文档正文返回上限，与 read_content_materials 一致。 */
    private static final int DOCUMENT_TEXT_LIMIT = 12_000;

    private final AigcBrandProfileService profileService;
    private final PermissionExecutionService permissionExecutionService;
    private final DocumentVersionApi documentVersionApi;

    public ReadBrandProfileToolHandler(
            AigcBrandProfileService profileService,
            PermissionExecutionService permissionExecutionService,
            DocumentVersionApi documentVersionApi) {
        this.profileService = Objects.requireNonNull(profileService, "profileService 不能为空");
        this.permissionExecutionService =
                Objects.requireNonNull(
                        permissionExecutionService, "permissionExecutionService 不能为空");
        this.documentVersionApi =
                Objects.requireNonNull(documentVersionApi, "documentVersionApi 不能为空");
    }

    @Override
    public String toolName() {
        return TOOL_NAME;
    }

    @Override
    public String description() {
        return "读取一个品牌/IP 身份与全部版本（含草稿，按版本号倒序）：定位、受众、语气、视觉风格、免责声明、禁用项、rules（defaultCta 等）"
                + "以及关联文档的 documentVersionId 与标题。传 versionId 时额外返回该版本（含草稿）关联文档的正文（documentContents），"
                + "每份最多 12000 字并标注是否截断；产品服务等事实只能取自正文，读不到的不要编造。"
                + "返回的 profile.version 是更新身份时需要的 expectedVersion。";
    }

    @Override
    public String displayName() {
        return "读取品牌资料";
    }

    @Override
    public boolean readOnly() {
        return true;
    }

    @Override
    public Map<String, Object> inputSchema() {
        return Map.of(
                "type",
                "object",
                "additionalProperties",
                false,
                "required",
                List.of(PROFILE_ID),
                "properties",
                Map.of(
                        PROFILE_ID,
                        Map.of(
                                "type",
                                "integer",
                                "minimum",
                                1,
                                "description",
                                "品牌 ID，取自 aigc.brand.profile.list 的结果"),
                        VERSION_ID,
                        Map.of(
                                "type",
                                "integer",
                                "minimum",
                                1,
                                "description",
                                "可选：需要读取文档正文的版本 ID（可为草稿），取自本工具返回的 versions[].id")));
    }

    @Override
    public Mono<ToolInvocationResult> invoke(ToolInvocation invocation) {
        Objects.requireNonNull(invocation, "invocation 不能为空");
        return Mono.fromCallable(() -> read(invocation)).subscribeOn(Schedulers.boundedElastic());
    }

    private ToolInvocationResult read(ToolInvocation invocation) {
        var arguments = invocation.arguments();
        BrandToolSupport.requireKnownArguments(
                arguments, Set.of(PROFILE_ID, VERSION_ID), TOOL_NAME);
        var profileId = BrandToolSupport.requiredPositiveLong(arguments, PROFILE_ID);
        var versionId = BrandToolSupport.optionalPositiveLong(arguments, VERSION_ID);
        var scope = BrandToolSupport.scope(invocation, TOOL_NAME);
        var result =
                BrandToolSupport.runAsCaller(
                        permissionExecutionService,
                        scope,
                        TOOL_NAME,
                        () -> load(profileId, versionId, scope));
        return new ToolInvocationResult(JsonUtils.toJsonString(result), Map.of("toolUnits", 1));
    }

    private Map<String, Object> load(Long profileId, Long versionId, BrandToolSupport.Scope scope) {
        var profile = profileService.getById(profileId);
        var versions = profileService.listVersions(profileId);
        var summary = new LinkedHashMap<String, Object>();
        summary.put("id", profile.id());
        summary.put("version", profile.version());
        summary.put("name", profile.name());
        summary.put("kind", profile.kind());
        summary.put("industry", profile.industry());
        summary.put("status", profile.status());
        summary.put("currentVersionId", profile.currentVersionId());
        var output = new LinkedHashMap<String, Object>();
        output.put("profile", summary);
        output.put(
                "versions",
                versions.stream()
                        .map(version -> version(version, profile.currentVersionId()))
                        .toList());
        if (versionId != null) {
            var target =
                    versions.stream()
                            .filter(version -> version.id().equals(versionId))
                            .findFirst()
                            .orElseThrow(
                                    () ->
                                            new IllegalArgumentException(
                                                    "versionId 不属于该品牌: " + versionId));
            output.put("documentContents", documentContents(target, scope));
        }
        return output;
    }

    /** 读取版本关联文档正文；访问权按调用用户校验，无权访问时整体失败而不是静默跳过。 */
    private List<Map<String, Object>> documentContents(
            AigcBrandProfileVersionVO version, BrandToolSupport.Scope scope) {
        if (version.documentVersionIds() == null || version.documentVersionIds().isEmpty()) {
            return List.of();
        }
        return documentVersionApi
                .requireAccessible(
                        version.documentVersionIds(),
                        scope.userId(),
                        scope.orgId(),
                        scope.workspaceId())
                .stream()
                .map(ReadBrandProfileToolHandler::document)
                .toList();
    }

    private static Map<String, Object> document(DocumentVersionView view) {
        var content = view.content() == null ? "" : view.content();
        var truncated = content.codePointCount(0, content.length()) > DOCUMENT_TEXT_LIMIT;
        var text =
                truncated
                        ? content.substring(0, content.offsetByCodePoints(0, DOCUMENT_TEXT_LIMIT))
                        : content;
        var document = new LinkedHashMap<String, Object>();
        document.put("documentVersionId", view.id());
        document.put("title", view.title());
        document.put("content", text);
        document.put("truncated", truncated);
        return document;
    }

    private Map<String, Object> version(AigcBrandProfileVersionVO version, Long currentVersionId) {
        var item = new LinkedHashMap<String, Object>();
        item.put("id", version.id());
        item.put("versionNo", version.versionNo());
        item.put("status", version.status());
        item.put("current", Objects.equals(version.id(), currentVersionId));
        item.put("positioning", version.positioning());
        item.put("audience", version.audience());
        item.put("toneOfVoice", version.toneOfVoice());
        item.put("visualStyle", version.visualStyle());
        item.put("disclaimer", version.disclaimer());
        item.put("forbiddenItems", version.forbiddenItems());
        item.put("rules", version.rules() == null ? Map.of() : version.rules());
        item.put(
                "documents",
                version.documents() == null
                        ? List.of()
                        : version.documents().stream()
                                .map(
                                        document ->
                                                Map.of(
                                                        "documentVersionId",
                                                        document.documentVersionId(),
                                                        "title",
                                                        Objects.requireNonNullElse(
                                                                document.title(), "")))
                                .toList());
        item.put("logoMediaVersionId", version.logoMediaVersionId());
        item.put("createTime", version.createTime());
        return item;
    }
}
