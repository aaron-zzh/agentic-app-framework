package com.xuejiai.aaf.module.ai.aigc.brand.tool;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.intelligent.agent.port.ContextAwareToolHandler;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocation;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocationResult;
import com.xuejiai.aaf.framework.security.PermissionExecutionService;
import com.xuejiai.aaf.module.ai.aigc.brand.domain.AigcBrandProfileVersion;
import com.xuejiai.aaf.module.ai.aigc.brand.repository.AigcBrandProfileVersionRepository;
import com.xuejiai.aaf.module.ai.aigc.brand.service.AigcBrandProfileService;
import com.xuejiai.aaf.module.ai.aigc.brand.vo.AigcBrandProfilePageDTO;
import com.xuejiai.aaf.module.ai.aigc.brand.vo.AigcBrandProfileVO;

import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * 列出当前工作区内调用用户可见的品牌/IP 身份及其最新版本概况。
 *
 * <p>可见范围由品牌资料 CRUD 安全管线（组织、工作区与个人归属）决定；最新版本只对已通过可见性过滤的品牌读取。
 */
@Component
public final class ListBrandProfilesToolHandler implements ContextAwareToolHandler {

    public static final String TOOL_NAME = "aigc.brand.profile.list";

    /** 单次最多返回的品牌数量。 */
    private static final int PAGE_SIZE = 50;

    private final AigcBrandProfileService profileService;
    private final AigcBrandProfileVersionRepository versionRepository;
    private final PermissionExecutionService permissionExecutionService;

    public ListBrandProfilesToolHandler(
            AigcBrandProfileService profileService,
            AigcBrandProfileVersionRepository versionRepository,
            PermissionExecutionService permissionExecutionService) {
        this.profileService = Objects.requireNonNull(profileService, "profileService 不能为空");
        this.versionRepository =
                Objects.requireNonNull(versionRepository, "versionRepository 不能为空");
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
        return "列出当前工作区内用户可见的品牌/IP 身份：id、名称、类型、行业、状态、当前发布版本 ID，以及最新版本的版本号与状态（draft/published）。"
                + "新建或完善品牌资料前先调用，确认是新建还是完善已有品牌。";
    }

    @Override
    public String displayName() {
        return "品牌资料列表";
    }

    @Override
    public boolean readOnly() {
        return true;
    }

    @Override
    public Map<String, Object> inputSchema() {
        return Map.of("type", "object", "additionalProperties", false, "properties", Map.of());
    }

    @Override
    public Mono<ToolInvocationResult> invoke(ToolInvocation invocation) {
        Objects.requireNonNull(invocation, "invocation 不能为空");
        return Mono.fromCallable(() -> list(invocation)).subscribeOn(Schedulers.boundedElastic());
    }

    private ToolInvocationResult list(ToolInvocation invocation) {
        BrandToolSupport.requireKnownArguments(invocation.arguments(), Set.of(), TOOL_NAME);
        var scope = BrandToolSupport.scope(invocation, TOOL_NAME);
        var result =
                BrandToolSupport.runAsCaller(
                        permissionExecutionService, scope, TOOL_NAME, this::listVisible);
        return new ToolInvocationResult(JsonUtils.toJsonString(result), Map.of("toolUnits", 1));
    }

    private Map<String, Object> listVisible() {
        var request = new AigcBrandProfilePageDTO();
        request.setPageNo(1);
        request.setPageSize(PAGE_SIZE);
        var page = profileService.page(request);
        var output = new LinkedHashMap<String, Object>();
        output.put("profiles", page.list().stream().map(this::profile).toList());
        output.put("total", page.total());
        output.put("truncated", page.total() > page.list().size());
        return output;
    }

    private Map<String, Object> profile(AigcBrandProfileVO profile) {
        var item = new LinkedHashMap<String, Object>();
        item.put("id", profile.id());
        item.put("version", profile.version());
        item.put("name", profile.name());
        item.put("kind", profile.kind());
        item.put("industry", profile.industry());
        item.put("status", profile.status());
        item.put("currentVersionId", profile.currentVersionId());
        item.put(
                "latestVersion",
                versionRepository
                        .findByBrandProfileIdAndDeletedFalseOrderByVersionNoDesc(profile.id())
                        .stream()
                        .findFirst()
                        .map(ListBrandProfilesToolHandler::versionSummary)
                        .orElse(null));
        return item;
    }

    private static Map<String, Object> versionSummary(AigcBrandProfileVersion version) {
        var summary = new LinkedHashMap<String, Object>();
        summary.put("id", version.getId());
        summary.put("versionNo", version.getVersionNo());
        summary.put("status", version.getStatus());
        return summary;
    }
}
