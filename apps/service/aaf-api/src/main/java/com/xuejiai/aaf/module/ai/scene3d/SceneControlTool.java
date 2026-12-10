package com.xuejiai.aaf.module.ai.scene3d;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.intelligent.agent.port.ContextAwareToolHandler;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocation;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocationResult;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.module.asset.api.AssetSceneApi;
import com.xuejiai.aaf.module.asset.api.SceneManifest;

import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * 3D 场景控制：按资产组装的场景清单校验指令并返回校验后的指令 JSON，由前端画布执行；DESCRIBE 只读返回清单摘要。纯展示，无业务副作用。
 *
 * <p>不信任模型输出：资产、动作、部件、动画、表情、材质都必须在 {@link AssetSceneApi#findManifest} 返回的清单内，且每个动作只接受其所需参数，
 * 非法即抛错，前端画布不会收到可执行指令。资产读取以 InvocationContext 冻结的组织与工作区执行（D30：当前工作区 + PARSED），不接受模型传入范围。
 */
@Component
public final class SceneControlTool implements ContextAwareToolHandler {

    public static final String TOOL_NAME = "scene_control";

    /** 指令动作。 */
    enum Action {
        DESCRIBE(Set.of()),
        PLAY_ANIMATION(Set.of("animation")),
        SET_EXPRESSION(Set.of("expression")),
        HIGHLIGHT(Set.of("targets")),
        FOCUS(Set.of("targets")),
        SET_VISIBLE(Set.of("targets", "visible")),
        SET_MATERIAL(Set.of("targets", "material")),
        RESET(Set.of());

        /** 该动作必需且仅接受的参数（assetId、action 之外）。 */
        private final Set<String> parameters;

        Action(Set<String> parameters) {
            this.parameters = parameters;
        }
    }

    private static final List<String> OPTIONAL_PARAMETERS =
            List.of("targets", "animation", "expression", "material", "visible");

    private final AssetSceneApi assetSceneApi;

    public SceneControlTool(AssetSceneApi assetSceneApi) {
        this.assetSceneApi = Objects.requireNonNull(assetSceneApi, "assetSceneApi 不能为空");
    }

    @Override
    public String toolName() {
        return TOOL_NAME;
    }

    @Override
    public String displayName() {
        return "3D 场景控制";
    }

    @Override
    public String description() {
        return "控制 3D 场景画布：播放动画、切换表情、高亮或聚焦部件、显示隐藏部件、更换部件材质、复位；DESCRIBE 只读返回当前资产的部件、动画、表情、材质清单。"
                + "assetId 为当前 3D 资产的 stable_id，取自会话结构化输入变量 currentAssetId。"
                + "部件、动画、表情、材质只能使用该资产清单中的 key；不清楚可用 key 时先调用 DESCRIBE，同一对话内可复用已取得的清单。"
                + "DESCRIBE、RESET 不带其他参数；PLAY_ANIMATION 需 animation；SET_EXPRESSION 需 expression；HIGHLIGHT、FOCUS 需 targets；"
                + "SET_VISIBLE 需 targets 与 visible；SET_MATERIAL 需 targets 与 material。"
                + "每个动作只传它需要的参数，一次回答可多次调用。"
                + "targets 可一次传多个部件（如高亮某动画驱动的全部部件）。";
    }

    /** 只读展示指令，轻量态可直接调用，不触发升级为任务。 */
    @Override
    public boolean readOnly() {
        return true;
    }

    @Override
    public Map<String, Object> inputSchema() {
        var properties = new LinkedHashMap<String, Object>();
        properties.put(
                "assetId",
                Map.of(
                        "type",
                        "string",
                        "description",
                        "3D 资产 stable_id（会话结构化输入变量 currentAssetId）"));
        properties.put(
                "action",
                Map.of(
                        "type",
                        "string",
                        "enum",
                        Arrays.stream(Action.values()).map(Enum::name).toList(),
                        "description",
                        "指令动作；DESCRIBE 只读返回清单摘要"));
        properties.put(
                "targets",
                Map.of(
                        "type",
                        "array",
                        "items",
                        Map.of("type", "string"),
                        "minItems",
                        1,
                        "description",
                        "部件 key 列表，HIGHLIGHT、FOCUS、SET_VISIBLE、SET_MATERIAL 必填"));
        properties.put(
                "animation", Map.of("type", "string", "description", "动画 key，PLAY_ANIMATION 必填"));
        properties.put(
                "expression", Map.of("type", "string", "description", "表情 key，SET_EXPRESSION 必填"));
        properties.put(
                "material", Map.of("type", "string", "description", "材质 key，SET_MATERIAL 必填"));
        properties.put("visible", Map.of("type", "boolean", "description", "是否显示，SET_VISIBLE 必填"));
        return Map.of(
                "type",
                "object",
                "additionalProperties",
                false,
                "required",
                List.of("assetId", "action"),
                "properties",
                properties);
    }

    @Override
    public Mono<ToolInvocationResult> invoke(ToolInvocation invocation) {
        Objects.requireNonNull(invocation, "invocation 不能为空");
        return Mono.fromCallable(() -> control(invocation))
                .subscribeOn(Schedulers.boundedElastic());
    }

    private ToolInvocationResult control(ToolInvocation invocation) {
        var arguments = invocation.arguments();
        for (var field : arguments.keySet()) {
            if (!"assetId".equals(field)
                    && !"action".equals(field)
                    && !OPTIONAL_PARAMETERS.contains(field)) {
                throw new IllegalArgumentException(TOOL_NAME + " 不接受参数: " + field);
            }
        }
        var action = requireAction(requireText(arguments, "action"));
        for (var field : OPTIONAL_PARAMETERS) {
            var present = arguments.containsKey(field);
            var expected = action.parameters.contains(field);
            if (expected && !present) {
                throw new IllegalArgumentException(
                        TOOL_NAME + " 的 " + action + " 缺少必需参数: " + field);
            }
            if (!expected && present) {
                throw new IllegalArgumentException(TOOL_NAME + " 的 " + action + " 不接受参数: " + field);
            }
        }
        var assetId = requireText(arguments, "assetId");
        var manifest = requireManifest(invocation, assetId);
        if (action == Action.DESCRIBE) {
            return new ToolInvocationResult(
                    describe(manifest),
                    Map.of(
                            "type",
                            TOOL_NAME,
                            "assetId",
                            manifest.assetId().toString(),
                            "action",
                            action.name()));
        }
        var command = new LinkedHashMap<String, Object>();
        command.put("type", TOOL_NAME);
        command.put("assetId", manifest.assetId().toString());
        command.put("action", action.name());
        if (action.parameters.contains("targets")) {
            command.put("targets", requireTargets(arguments.get("targets"), manifest));
        }
        if (action.parameters.contains("animation")) {
            command.put(
                    "animation",
                    requireKey(
                            arguments,
                            "animation",
                            manifest.animations(),
                            SceneManifest.Animation::key));
        }
        if (action.parameters.contains("expression")) {
            command.put(
                    "expression",
                    requireKey(
                            arguments,
                            "expression",
                            manifest.expressions(),
                            SceneManifest.Expression::key));
        }
        if (action.parameters.contains("material")) {
            command.put(
                    "material",
                    requireKey(
                            arguments,
                            "material",
                            manifest.materials(),
                            SceneManifest.Material::key));
        }
        if (action.parameters.contains("visible")) {
            if (!(arguments.get("visible") instanceof Boolean visible)) {
                throw new IllegalArgumentException(TOOL_NAME + " 的 visible 必须为布尔值");
            }
            command.put("visible", visible);
        }
        var commandJson = JsonUtils.toJsonString(command);
        // clientCommand 经工具证据白名单与公共事件映射透出给前端卡片执行；内容只来自清单与已校验参数
        return new ToolInvocationResult(
                commandJson,
                Map.of(
                        "type",
                        TOOL_NAME,
                        "assetId",
                        manifest.assetId().toString(),
                        "action",
                        action.name(),
                        "clientCommand",
                        commandJson));
    }

    /** 以 InvocationContext 冻结的组织与工作区读取清单；资产不存在、未解析或不属于当前工作区统一拒绝。 */
    private SceneManifest requireManifest(ToolInvocation invocation, String assetId) {
        var context = invocation.context();
        var stableId = parseAssetId(assetId);
        if (context == null || context.workspaceId() == null || context.tenantId() == null) {
            throw unavailable(assetId);
        }
        var orgId = trustedOrgId(context.tenantId().value());
        return OrgContext.runIfAbsent(
                        orgId, context.workspaceId(), () -> assetSceneApi.findManifest(stableId))
                .orElseThrow(() -> unavailable(assetId));
    }

    /** 清单摘要：让模型按中文名找到正确的 key，并知道每个动画驱动哪些部件；部件附已配置的供应商与总成名称。 */
    static String describe(SceneManifest manifest) {
        var suppliers =
                manifest.suppliers().stream()
                        .collect(
                                Collectors.toMap(
                                        SceneManifest.Supplier::key,
                                        SceneManifest.Supplier::name,
                                        (left, right) -> left));
        var assemblies =
                manifest.assemblies().stream()
                        .collect(
                                Collectors.toMap(
                                        SceneManifest.Assembly::key,
                                        SceneManifest.Assembly::name,
                                        (left, right) -> left));
        var text = new StringBuilder();
        text.append("资产 ")
                .append(manifest.assetId())
                .append("（")
                .append(manifest.name())
                .append("）");
        text.append("\n部件：");
        for (var part : manifest.parts()) {
            text.append(part.key()).append("=").append(part.name());
            if (part.supplier() != null) {
                text.append("，供应商 ")
                        .append(suppliers.getOrDefault(part.supplier(), part.supplier()));
            }
            if (part.assembly() != null) {
                text.append("，总成 ")
                        .append(assemblies.getOrDefault(part.assembly(), part.assembly()));
            }
            text.append("；");
        }
        text.append("\n动画（key=中文名→驱动部件）：");
        manifest.animations()
                .forEach(
                        a ->
                                text.append(a.key())
                                        .append("=")
                                        .append(a.name())
                                        .append("→")
                                        .append(String.join(",", a.drivesParts()))
                                        .append("；"));
        text.append("\n表情：");
        manifest.expressions()
                .forEach(e -> text.append(e.key()).append("=").append(e.name()).append("；"));
        text.append("\n材质：");
        manifest.materials()
                .forEach(m -> text.append(m.key()).append("=").append(m.name()).append("；"));
        return text.toString();
    }

    private static Action requireAction(String value) {
        try {
            return Action.valueOf(value);
        } catch (IllegalArgumentException failure) {
            throw new IllegalArgumentException(
                    TOOL_NAME + " 未知动作: " + value + "，可用动作：" + Arrays.toString(Action.values()));
        }
    }

    private static List<String> requireTargets(Object value, SceneManifest manifest) {
        if (!(value instanceof List<?> list) || list.isEmpty()) {
            throw new IllegalArgumentException(TOOL_NAME + " 的 targets 必须为非空部件 key 数组");
        }
        var known = keys(manifest.parts(), SceneManifest.Part::key);
        var targets = new LinkedHashSet<String>();
        for (var item : list) {
            if (!(item instanceof String target) || !known.contains(target)) {
                throw new IllegalArgumentException(TOOL_NAME + " 未知部件: " + item + "，可用部件：" + known);
            }
            targets.add(target);
        }
        return List.copyOf(targets);
    }

    private static <T> String requireKey(
            Map<String, Object> arguments, String field, List<T> items, Function<T, String> key) {
        var value = requireText(arguments, field);
        var known = keys(items, key);
        if (!known.contains(value)) {
            throw new IllegalArgumentException(
                    TOOL_NAME + " 未知 " + field + ": " + value + "，可用值：" + known);
        }
        return value;
    }

    private static <T> List<String> keys(List<T> items, Function<T, String> key) {
        return items.stream().map(key).toList();
    }

    private static String requireText(Map<String, Object> arguments, String field) {
        if (!(arguments.get(field) instanceof String text) || text.isBlank()) {
            throw new IllegalArgumentException(TOOL_NAME + " 的 " + field + " 必须为非空字符串");
        }
        return text.trim();
    }

    private static UUID parseAssetId(String assetId) {
        try {
            return UUID.fromString(assetId);
        } catch (IllegalArgumentException failure) {
            throw unavailable(assetId);
        }
    }

    private static IllegalArgumentException unavailable(String assetId) {
        return new IllegalArgumentException(TOOL_NAME + " 资产不存在或不可用: " + assetId);
    }

    private static Long trustedOrgId(String value) {
        try {
            var parsed = Long.parseLong(value);
            if (parsed > 0) {
                return parsed;
            }
        } catch (NumberFormatException ignored) {
            // 统一在下方拒绝无效组织身份。
        }
        throw new IllegalStateException(TOOL_NAME + " 的可信 orgId 不是正整数");
    }
}
