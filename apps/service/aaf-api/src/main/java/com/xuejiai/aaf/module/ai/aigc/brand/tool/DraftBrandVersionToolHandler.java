package com.xuejiai.aaf.module.ai.aigc.brand.tool;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.intelligent.agent.port.ContextAwareToolHandler;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocation;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocationResult;
import com.xuejiai.aaf.framework.security.PermissionExecutionService;
import com.xuejiai.aaf.module.ai.aigc.brand.service.AigcBrandProfileService;
import com.xuejiai.aaf.module.ai.aigc.brand.vo.AigcBrandProfileVersionCreateDTO;
import com.xuejiai.aaf.module.ai.aigc.brand.vo.AigcBrandProfileVersionVO;
import com.xuejiai.aaf.module.document.api.DocumentVersionApi;

import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * 为品牌/IP 起草一个新的草稿版本；只创建 draft，不发布。
 *
 * <p>未传的字段以当前发布版本（没有时取最新版本）为底稿继承，与品牌页新版本预填一致：底稿 rules 中的其他键与 logo 保留， 参考媒体不继承；未传 documentVersionIds
 * 时底稿关联文档换成各自的当前版本，已无访问权或已删除的文档丢弃。 文本传空字符串表示清空该字段。文档访问权、品牌归属与乐观锁由服务层按调用用户校验。
 */
@Component
public final class DraftBrandVersionToolHandler implements ContextAwareToolHandler {

    public static final String TOOL_NAME = "aigc.brand.version.draft";

    private static final String PROFILE_ID = "profileId";
    private static final String DEFAULT_CTA = "defaultCta";
    private static final String DOCUMENT_VERSION_IDS = "documentVersionIds";

    /** rules 中默认 CTA 的约定键。 */
    private static final String RULES_DEFAULT_CTA = "defaultCta";

    /** 单个版本最多引用的资料文档数。 */
    private static final int MAX_DOCUMENTS = 20;

    /** 版本文本字段：参数名、描述与从底稿读取的方法。 */
    private static final Map<String, TextField> TEXT_FIELDS = textFields();

    private final AigcBrandProfileService profileService;
    private final PermissionExecutionService permissionExecutionService;
    private final DocumentVersionApi documentVersionApi;

    public DraftBrandVersionToolHandler(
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
        return "为品牌/IP 创建新的草稿版本（只建草稿，不发布）。未传的字段沿用当前发布版本（没有时取最新版本），"
                + "传空字符串表示清空该字段；documentVersionIds 传入时整体替换关联文档，未传时沿用底稿关联的文档并换成各自的最新版本。"
                + "调用前须向用户复述将保存的内容并取得确认；创建后提醒用户到品牌页确认发布。";
    }

    @Override
    public String displayName() {
        return "起草品牌资料版本";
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
        var properties = new LinkedHashMap<String, Object>();
        properties.put(PROFILE_ID, Map.of("type", "integer", "minimum", 1, "description", "品牌 ID"));
        TEXT_FIELDS.forEach(
                (key, field) ->
                        properties.put(
                                key,
                                Map.of(
                                        "type",
                                        "string",
                                        "maxLength",
                                        BrandToolSupport.VERSION_TEXT_MAX,
                                        "description",
                                        field.description())));
        properties.put(
                DEFAULT_CTA,
                Map.of(
                        "type",
                        "string",
                        "maxLength",
                        BrandToolSupport.VERSION_TEXT_MAX,
                        "description",
                        "默认行动引导，写入 rules.defaultCta"));
        properties.put(
                DOCUMENT_VERSION_IDS,
                Map.of(
                        "type",
                        "array",
                        "maxItems",
                        MAX_DOCUMENTS,
                        "uniqueItems",
                        true,
                        "items",
                        Map.of("type", "integer", "minimum", 1),
                        "description",
                        "关联的资料文档版本 ID；不传则沿用底稿的关联文档，传空数组表示不关联"));
        return Map.of(
                "type",
                "object",
                "additionalProperties",
                false,
                "required",
                List.of(PROFILE_ID),
                "properties",
                properties);
    }

    @Override
    public Mono<ToolInvocationResult> invoke(ToolInvocation invocation) {
        Objects.requireNonNull(invocation, "invocation 不能为空");
        return Mono.fromCallable(() -> draft(invocation)).subscribeOn(Schedulers.boundedElastic());
    }

    private ToolInvocationResult draft(ToolInvocation invocation) {
        var arguments = invocation.arguments();
        var allowed = new LinkedHashSet<>(TEXT_FIELDS.keySet());
        allowed.addAll(Set.of(PROFILE_ID, DEFAULT_CTA, DOCUMENT_VERSION_IDS));
        BrandToolSupport.requireKnownArguments(arguments, allowed, TOOL_NAME);
        var profileId = BrandToolSupport.requiredPositiveLong(arguments, PROFILE_ID);
        var texts = new LinkedHashMap<String, String>();
        for (var key : TEXT_FIELDS.keySet()) {
            texts.put(
                    key,
                    BrandToolSupport.optionalText(
                            arguments, key, BrandToolSupport.VERSION_TEXT_MAX));
        }
        var defaultCta =
                BrandToolSupport.optionalText(
                        arguments, DEFAULT_CTA, BrandToolSupport.VERSION_TEXT_MAX);
        var documentVersionIds =
                BrandToolSupport.optionalPositiveLongList(
                        arguments, DOCUMENT_VERSION_IDS, MAX_DOCUMENTS);
        var scope = BrandToolSupport.scope(invocation, TOOL_NAME);
        var input = new DraftInput(profileId, texts, defaultCta, documentVersionIds);
        var result =
                BrandToolSupport.runAsCaller(
                        permissionExecutionService, scope, TOOL_NAME, () -> create(input));
        var metadata = new LinkedHashMap<String, Object>();
        metadata.put("artifactState", "DRAFT");
        metadata.put("artifactType", "BRAND_PROFILE_VERSION");
        metadata.put("artifactId", profileId);
        metadata.put("artifactVersionId", result.get("versionId"));
        metadata.put("reversible", true);
        return new ToolInvocationResult(JsonUtils.toJsonString(result), metadata);
    }

    private Map<String, Object> create(DraftInput input) {
        var profile = profileService.getById(input.profileId());
        var versions = profileService.listVersions(input.profileId());
        var base =
                versions.stream()
                        .filter(version -> version.id().equals(profile.currentVersionId()))
                        .findFirst()
                        .or(() -> versions.stream().findFirst())
                        .orElse(null);
        var rules = new LinkedHashMap<String, Object>();
        if (base != null && base.rules() != null) {
            rules.putAll(base.rules());
        }
        if (input.defaultCta() != null) {
            if (input.defaultCta().isEmpty()) {
                rules.remove(RULES_DEFAULT_CTA);
            } else {
                rules.put(RULES_DEFAULT_CTA, input.defaultCta());
            }
        }
        var command =
                new AigcBrandProfileVersionCreateDTO(
                        profile.version(),
                        resolve(input, "positioning", base),
                        resolve(input, "audience", base),
                        resolve(input, "toneOfVoice", base),
                        resolve(input, "visualStyle", base),
                        resolve(input, "disclaimer", base),
                        resolve(input, "forbiddenItems", base),
                        rules,
                        List.of(),
                        input.documentVersionIds() != null
                                ? input.documentVersionIds()
                                : currentDocumentVersionIds(base),
                        base == null ? null : base.logoMediaVersionId());
        var created = profileService.createVersion(input.profileId(), command);
        var output = new LinkedHashMap<String, Object>();
        output.put("profileId", input.profileId());
        output.put("versionId", created.id());
        output.put("versionNo", created.versionNo());
        output.put("status", created.status());
        output.put("baseVersionId", base == null ? null : base.id());
        output.put("published", false);
        output.put("message", "已创建草稿版本，请到品牌页确认发布");
        return output;
    }

    /**
     * 底稿关联文档换成各自的当前版本，与品牌页预填一致：无访问权或已删除（documentId 为空）的文档丢弃。
     *
     * @throws IllegalArgumentException 文档已没有当前版本时，提示模型改为显式传入 documentVersionIds
     */
    private List<Long> currentDocumentVersionIds(AigcBrandProfileVersionVO base) {
        if (base == null || base.documents() == null) {
            return List.of();
        }
        var documentIds = new LinkedHashSet<Long>();
        var titles = new LinkedHashMap<Long, String>();
        for (var document : base.documents()) {
            if (document.documentId() != null && documentIds.add(document.documentId())) {
                titles.put(
                        document.documentId(),
                        Objects.requireNonNullElse(
                                document.title(), "文档 #" + document.documentId()));
            }
        }
        if (documentIds.isEmpty()) {
            return List.of();
        }
        var current = documentVersionApi.findCurrent(documentIds);
        var missing =
                documentIds.stream()
                        .filter(id -> !current.containsKey(id))
                        .map(titles::get)
                        .toList();
        if (!missing.isEmpty()) {
            throw new IllegalArgumentException(
                    "以下资料文档没有可用的当前版本，请改为显式传入 documentVersionIds：" + String.join("、", missing));
        }
        return documentIds.stream().map(id -> current.get(id).id()).toList();
    }

    /** 传入值优先（空串表示清空），未传时取底稿字段。 */
    private static String resolve(DraftInput input, String key, AigcBrandProfileVersionVO base) {
        var value = input.texts().get(key);
        if (value != null) {
            return value.isEmpty() ? null : value;
        }
        return base == null ? null : TEXT_FIELDS.get(key).reader().apply(base);
    }

    private static Map<String, TextField> textFields() {
        var fields = new LinkedHashMap<String, TextField>();
        fields.put(
                "positioning",
                new TextField("品牌定位：是谁、做什么、核心差异", AigcBrandProfileVersionVO::positioning));
        fields.put("audience", new TextField("目标受众，多类用分号分隔", AigcBrandProfileVersionVO::audience));
        fields.put(
                "toneOfVoice", new TextField("表达调性与用词原则", AigcBrandProfileVersionVO::toneOfVoice));
        fields.put(
                "visualStyle",
                new TextField("视觉风格（配色、质感、版式）", AigcBrandProfileVersionVO::visualStyle));
        fields.put(
                "disclaimer",
                new TextField("对外内容统一附带的免责声明", AigcBrandProfileVersionVO::disclaimer));
        fields.put(
                "forbiddenItems",
                new TextField("禁用项：不得出现的内容与用语，分号分隔", AigcBrandProfileVersionVO::forbiddenItems));
        return Collections.unmodifiableMap(fields);
    }

    /** 版本文本字段的模型描述与底稿读取方法。 */
    private record TextField(
            String description, Function<AigcBrandProfileVersionVO, String> reader) {}

    /** 已校验的起草参数；texts 中 null 表示未传。 */
    private record DraftInput(
            Long profileId,
            Map<String, String> texts,
            String defaultCta,
            List<Long> documentVersionIds) {}
}
