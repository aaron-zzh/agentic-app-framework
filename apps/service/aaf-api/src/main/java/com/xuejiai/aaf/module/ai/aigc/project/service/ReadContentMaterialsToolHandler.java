package com.xuejiai.aaf.module.ai.aigc.project.service;

import java.util.ArrayList;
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
 * <p>项目域（InvocationContext 绑定 projectId）只读该项目冻结引用的品牌版本与项目文档，不接受任何范围参数； 创建草稿域（尚无 projectId）只按 {@code
 * brandProfileVersionId} 读取一个当前工作区可见的已发布品牌版本，文档正文按调用用户的访问权校验。 文档正文逐份限长返回并标注是否截断。
 */
@Component
public final class ReadContentMaterialsToolHandler implements ContextAwareToolHandler {

    public static final String TOOL_NAME = "read_content_materials";

    private static final String BRAND_VERSION_ARGUMENT = "brandProfileVersionId";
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
                + "项目内调用不传参数；新建项目阶段必须传指令中给出的 brandProfileVersionId。"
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
                                "仅新建项目阶段使用：指令中给出的品牌资料版本 ID")));
    }

    @Override
    public Mono<ToolInvocationResult> invoke(ToolInvocation invocation) {
        Objects.requireNonNull(invocation, "invocation 不能为空");
        return Mono.fromCallable(() -> read(invocation)).subscribeOn(Schedulers.boundedElastic());
    }

    private ToolInvocationResult read(ToolInvocation invocation) {
        var context = invocation.context();
        var arguments = invocation.arguments();
        if (!Set.of(BRAND_VERSION_ARGUMENT).containsAll(arguments.keySet())) {
            throw new IllegalArgumentException(TOOL_NAME + " 只接受 " + BRAND_VERSION_ARGUMENT);
        }
        var workspaceId = context.workspaceId();
        if (workspaceId == null) {
            throw new IllegalArgumentException(TOOL_NAME + " 需要 InvocationContext 绑定 workspaceId");
        }
        var userId = Long.parseLong(context.userId().value());
        var orgId = Long.parseLong(context.tenantId().value());
        var result = new LinkedHashMap<String, Object>();
        if (context.projectId() != null) {
            if (arguments.containsKey(BRAND_VERSION_ARGUMENT)) {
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
            var value = arguments.get(BRAND_VERSION_ARGUMENT);
            if (!(value instanceof Number number) || number.longValue() < 1) {
                throw new IllegalArgumentException(
                        TOOL_NAME + " 在新建项目阶段必须提供正整数 " + BRAND_VERSION_ARGUMENT);
            }
            var brand = brandApi.requireVersion(number.longValue(), workspaceId);
            result.put("brands", List.of(brandMaterial(brand, userId, orgId, workspaceId)));
            result.put("projectDocuments", List.of());
        }
        return new ToolInvocationResult(JsonUtils.toJsonString(result), Map.of("toolUnits", 1));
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
