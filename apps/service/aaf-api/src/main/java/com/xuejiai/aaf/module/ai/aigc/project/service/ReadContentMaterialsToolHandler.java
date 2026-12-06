package com.xuejiai.aaf.module.ai.aigc.project.service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.intelligent.agent.port.ContextAwareToolHandler;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocation;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocationResult;
import com.xuejiai.aaf.module.ai.aigc.brand.api.AigcBrandApi;
import com.xuejiai.aaf.module.ai.aigc.brand.api.AigcBrandProfileVersionView;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectApi;
import com.xuejiai.aaf.module.ai.aigc.project.domain.AigcProjectDocumentRef;
import com.xuejiai.aaf.module.ai.aigc.project.domain.AigcProjectProfileRef;
import com.xuejiai.aaf.module.ai.aigc.project.repository.AigcProjectDocumentRefRepository;
import com.xuejiai.aaf.module.ai.aigc.project.repository.AigcProjectProfileRefRepository;
import com.xuejiai.aaf.module.document.api.DocumentVersionApi;
import com.xuejiai.aaf.module.document.api.DocumentVersionApi.DocumentVersionView;

import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * 读取内容创作素材：品牌资料与其挂载的文档正文，以及项目上传的资料文档。
 *
 * <p>项目域（InvocationContext 绑定 projectId）只读该项目冻结引用的品牌版本与项目文档，不接受任何范围参数； 创建草稿域（尚无 projectId）按 {@code
 * brandProfileVersionId}、{@code documentVersionIds}、{@code documentIds}
 * 读取（至少提供一项）：品牌版本须为当前工作区可见的已发布版本， 文档按固定版本或当前版本读取，正文一律按调用用户的访问权校验。 文档正文逐份限长返回并标注是否截断。
 */
@Component
public final class ReadContentMaterialsToolHandler implements ContextAwareToolHandler {

    public static final String TOOL_NAME = "read_content_materials";

    private static final String BRAND_VERSION_ARGUMENT = "brandProfileVersionId";
    private static final String DOCUMENT_VERSION_IDS_ARGUMENT = "documentVersionIds";
    private static final String DOCUMENT_IDS_ARGUMENT = "documentIds";
    private static final Set<String> ALLOWED_ARGUMENTS =
            new LinkedHashSet<>(
                    List.of(
                            BRAND_VERSION_ARGUMENT,
                            DOCUMENT_VERSION_IDS_ARGUMENT,
                            DOCUMENT_IDS_ARGUMENT));
    private static final int MAX_DOCUMENT_ARGUMENT_SIZE = 20;
    private static final int DOCUMENT_TEXT_LIMIT = 12_000;

    private final AigcProjectApi projectApi;
    private final AigcBrandApi brandApi;
    private final AigcProjectProfileRefRepository profileRefRepository;
    private final AigcProjectDocumentRefRepository documentRefRepository;
    private final DocumentVersionApi documentVersionApi;

    public ReadContentMaterialsToolHandler(
            AigcProjectApi projectApi,
            AigcBrandApi brandApi,
            AigcProjectProfileRefRepository profileRefRepository,
            AigcProjectDocumentRefRepository documentRefRepository,
            DocumentVersionApi documentVersionApi) {
        this.projectApi = Objects.requireNonNull(projectApi, "projectApi 不能为空");
        this.brandApi = Objects.requireNonNull(brandApi, "brandApi 不能为空");
        this.profileRefRepository =
                Objects.requireNonNull(profileRefRepository, "profileRefRepository 不能为空");
        this.documentRefRepository =
                Objects.requireNonNull(documentRefRepository, "documentRefRepository 不能为空");
        this.documentVersionApi =
                Objects.requireNonNull(documentVersionApi, "documentVersionApi 不能为空");
    }

    @Override
    public String toolName() {
        return TOOL_NAME;
    }

    @Override
    public String description() {
        return "读取品牌资料（名称、定位、调性、禁用项、免责声明、默认 CTA）及其挂载文档的正文，以及当前项目上传的资料文档。"
                + "项目内调用不传参数；新建项目阶段按指令给出的 brandProfileVersionId（品牌资料版本）、"
                + "documentVersionIds（文档固定版本）、documentIds（文档当前版本）传参，至少提供一个。"
                + "产品服务、价格、案例等事实只能取自返回内容，读不到的不要编造。";
    }

    @Override
    public String displayName() {
        return "读取品牌与项目资料";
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
                "properties",
                Map.of(
                        BRAND_VERSION_ARGUMENT,
                        Map.of(
                                "type",
                                "integer",
                                "minimum",
                                1,
                                "description",
                                "仅新建项目阶段使用：指令中给出的品牌资料版本 ID"),
                        DOCUMENT_VERSION_IDS_ARGUMENT,
                        idArraySchema("仅新建项目阶段使用：指令中给出的项目资料文档版本 ID（读取固定版本）"),
                        DOCUMENT_IDS_ARGUMENT,
                        idArraySchema("仅新建项目阶段使用：指令中给出的项目资料文档 ID（读取当前版本）")));
    }

    private static Map<String, Object> idArraySchema(String description) {
        return Map.of(
                "type",
                "array",
                "maxItems",
                MAX_DOCUMENT_ARGUMENT_SIZE,
                "items",
                Map.of("type", "integer", "minimum", 1),
                "description",
                description);
    }

    @Override
    public Mono<ToolInvocationResult> invoke(ToolInvocation invocation) {
        Objects.requireNonNull(invocation, "invocation 不能为空");
        return Mono.fromCallable(() -> read(invocation)).subscribeOn(Schedulers.boundedElastic());
    }

    private ToolInvocationResult read(ToolInvocation invocation) {
        var context = invocation.context();
        var arguments = invocation.arguments();
        if (!ALLOWED_ARGUMENTS.containsAll(arguments.keySet())) {
            throw new IllegalArgumentException(
                    TOOL_NAME + " 只接受 " + String.join("、", ALLOWED_ARGUMENTS));
        }
        var workspaceId = context.workspaceId();
        if (workspaceId == null) {
            throw new IllegalArgumentException(TOOL_NAME + " 需要 InvocationContext 绑定 workspaceId");
        }
        var userId = Long.parseLong(context.userId().value());
        var orgId = Long.parseLong(context.tenantId().value());
        var result = new LinkedHashMap<String, Object>();
        if (context.projectId() != null) {
            if (!arguments.isEmpty()) {
                throw new IllegalArgumentException(TOOL_NAME + " 在项目内调用时不接受范围参数");
            }
            var project = projectApi.requireProject(context.projectId());
            if (!workspaceId.equals(project.workspaceId())) {
                throw new IllegalArgumentException("受信 workspace 与项目不一致");
            }
            var versionIds =
                    profileRefRepository.findByProjectIdOrderByIdAsc(project.id()).stream()
                            .map(AigcProjectProfileRef::getBrandProfileVersionId)
                            .toList();
            result.put(
                    "brands",
                    brandApi.requireVersions(versionIds, workspaceId).stream()
                            .map(brand -> brandMaterial(brand, userId, orgId, workspaceId))
                            .toList());
            result.put(
                    "projectDocuments", projectDocuments(project.id(), userId, orgId, workspaceId));
        } else {
            var brandVersionId = positiveId(arguments.get(BRAND_VERSION_ARGUMENT));
            var documentVersionIds = idList(arguments, DOCUMENT_VERSION_IDS_ARGUMENT);
            var documentIds = idList(arguments, DOCUMENT_IDS_ARGUMENT);
            if (brandVersionId == null && documentVersionIds.isEmpty() && documentIds.isEmpty()) {
                throw new IllegalArgumentException(
                        TOOL_NAME
                                + " 在新建项目阶段需要品牌版本或文档：至少提供 "
                                + BRAND_VERSION_ARGUMENT
                                + "、"
                                + DOCUMENT_VERSION_IDS_ARGUMENT
                                + " 或 "
                                + DOCUMENT_IDS_ARGUMENT
                                + " 之一");
            }
            result.put(
                    "brands",
                    brandVersionId == null
                            ? List.of()
                            : List.of(
                                    brandMaterial(
                                            brandApi.requireVersion(brandVersionId, workspaceId),
                                            userId,
                                            orgId,
                                            workspaceId)));
            result.put(
                    "projectDocuments",
                    draftDocuments(documentVersionIds, documentIds, userId, orgId, workspaceId));
        }
        return new ToolInvocationResult(JsonUtils.toJsonString(result), Map.of("toolUnits", 1));
    }

    /** 创建草稿域文档：固定版本与当前版本均按调用用户校验访问权，documentIds 来自 LLM 参数不可直接信任。 */
    private List<Map<String, Object>> draftDocuments(
            List<Long> documentVersionIds,
            List<Long> documentIds,
            Long userId,
            Long orgId,
            Long workspaceId) {
        var documents = new ArrayList<Map<String, Object>>();
        if (!documentVersionIds.isEmpty()) {
            documentVersionApi
                    .requireAccessible(documentVersionIds, userId, orgId, workspaceId)
                    .stream()
                    .map(this::document)
                    .forEach(documents::add);
        }
        if (!documentIds.isEmpty()) {
            var current = documentVersionApi.findCurrent(documentIds);
            var currentVersionIds = new ArrayList<Long>();
            for (Long documentId : documentIds) {
                var version = current.get(documentId);
                if (version == null) {
                    throw new IllegalArgumentException("文档不存在或没有当前版本: " + documentId);
                }
                currentVersionIds.add(version.id());
            }
            documentVersionApi
                    .requireAccessible(currentVersionIds, userId, orgId, workspaceId)
                    .stream()
                    .map(this::document)
                    .forEach(documents::add);
        }
        return documents;
    }

    private static Long positiveId(Object value) {
        if (value == null) {
            return null;
        }
        if (!(value instanceof Number number)
                || number.doubleValue() != Math.floor(number.doubleValue())
                || number.longValue() < 1) {
            throw new IllegalArgumentException(TOOL_NAME + " 的 ID 参数必须是正整数: " + value);
        }
        return number.longValue();
    }

    private static List<Long> idList(Map<String, Object> arguments, String key) {
        var value = arguments.get(key);
        if (value == null) {
            return List.of();
        }
        if (!(value instanceof List<?> items)) {
            throw new IllegalArgumentException(TOOL_NAME + " 的 " + key + " 必须是正整数数组");
        }
        if (items.size() > MAX_DOCUMENT_ARGUMENT_SIZE) {
            throw new IllegalArgumentException(
                    TOOL_NAME + " 的 " + key + " 最多 " + MAX_DOCUMENT_ARGUMENT_SIZE + " 项");
        }
        var ids = new LinkedHashSet<Long>();
        for (Object item : items) {
            var id = positiveId(item);
            if (id == null) {
                throw new IllegalArgumentException(TOOL_NAME + " 的 " + key + " 不能包含空值");
            }
            ids.add(id);
        }
        return List.copyOf(ids);
    }

    private Map<String, Object> brandMaterial(
            AigcBrandProfileVersionView brand, Long userId, Long orgId, Long workspaceId) {
        var material = new LinkedHashMap<String, Object>();
        material.put("name", brand.name());
        material.put("profileType", brand.profileType());
        material.put("versionId", brand.versionId());
        material.put("positioning", brand.positioning());
        material.put("audience", brand.audience());
        material.put("toneOfVoice", brand.toneOfVoice());
        material.put("visualStyle", brand.visualStyle());
        material.put("disclaimer", brand.disclaimer());
        material.put("forbiddenItems", brand.forbiddenItems());
        material.put("rules", brand.rulesJson());
        material.put(
                "documents",
                documentVersionApi
                        .requireAccessible(brand.documentVersionIds(), userId, orgId, workspaceId)
                        .stream()
                        .map(this::document)
                        .toList());
        return material;
    }

    private List<Map<String, Object>> projectDocuments(
            Long projectId, Long userId, Long orgId, Long workspaceId) {
        var references = documentRefRepository.findByProjectIdOrderBySortOrderAscIdAsc(projectId);
        var pinned = new ArrayList<Long>();
        var floating = new ArrayList<Long>();
        for (AigcProjectDocumentRef reference : references) {
            if (reference.getSelectedDocumentVersionId() != null) {
                pinned.add(reference.getSelectedDocumentVersionId());
            } else if (reference.getDocumentId() != null) {
                floating.add(reference.getDocumentId());
            }
        }
        var documents = new ArrayList<Map<String, Object>>();
        documentVersionApi.requireAccessible(pinned, userId, orgId, workspaceId).stream()
                .map(this::document)
                .forEach(documents::add);
        documentVersionApi.findCurrent(floating).values().stream()
                .map(this::document)
                .forEach(documents::add);
        return documents;
    }

    private Map<String, Object> document(DocumentVersionView version) {
        var content = version.content() == null ? "" : version.content();
        var truncated = content.codePointCount(0, content.length()) > DOCUMENT_TEXT_LIMIT;
        var text =
                truncated
                        ? content.substring(0, content.offsetByCodePoints(0, DOCUMENT_TEXT_LIMIT))
                        : content;
        var document = new LinkedHashMap<String, Object>();
        document.put("documentVersionId", version.id());
        document.put("title", version.title());
        document.put("content", text);
        document.put("truncated", truncated);
        return document;
    }
}
