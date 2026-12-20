package com.xuejiai.aaf.framework.intelligent.infrastructure.agentscope.tool;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.beans.factory.ObjectProvider;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.tool.ConnectorToolCallback;
import com.xuejiai.aaf.framework.engine.tool.ToolCatalogEntry;
import com.xuejiai.aaf.framework.engine.tool.ToolCatalogProvider;
import com.xuejiai.aaf.framework.engine.tool.ToolRegistry;
import com.xuejiai.aaf.framework.intelligent.agent.model.ToolRef;
import com.xuejiai.aaf.framework.intelligent.agent.port.ContextAwareToolHandler;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolCatalogPort;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort;
import com.xuejiai.aaf.framework.security.PermissionExecutionContextHolder;

import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;
import tools.jackson.core.type.TypeReference;

/**
 * 基于生产工具注册中心和 SQL 目录实现 P2 工具端口。
 *
 * <p>目录负责元数据（启用状态、只读/可撤销、权限码、schema），注册中心负责真实 callback。 Connector/MCP 类工具在此只做校验，实际调用必须走
 * ConnectorActionPort。
 */
public final class RegistryToolPortAdapter implements ToolCatalogPort, ToolInvocationPort {

    /** P2 只支持工具定义版本 1。 */
    private static final long SUPPORTED_VERSION = 1;

    /** 受信参数名：只能由网关注入，禁止出现在模型可见 schema 中。 */
    private static final Set<String> RESERVED_CONNECTOR_PARAMETERS =
            Set.of("credentialhandle", "vaultref", "idempotencykey", "provideridempotencykey");

    private final ToolRegistry registry;
    private final ToolCatalogProvider catalog;
    private final ObjectProvider<ContextAwareToolHandler> handlers;

    /** 内置处理器索引，首次使用时惰性构建。 */
    private volatile Map<String, ContextAwareToolHandler> handlerIndex;

    public RegistryToolPortAdapter(
            ToolRegistry registry,
            ToolCatalogProvider catalog,
            ObjectProvider<ContextAwareToolHandler> handlers) {
        this.registry = Objects.requireNonNull(registry, "registry 不能为空");
        this.catalog = Objects.requireNonNull(catalog, "catalog 不能为空");
        this.handlers = Objects.requireNonNull(handlers, "handlers 不能为空");
    }

    /** 逐项解析并保持与入参同序，供 Toolkit 做对位校验。 */
    @Override
    public List<ToolDefinition> resolve(List<ToolRef> tools) {
        Objects.requireNonNull(tools, "tools 不能为空");
        return tools.stream().map(this::resolveOne).toList();
    }

    /**
     * 本地 callback 与上下文感知内置工具均在 boundedElastic 执行，避免阻塞事件循环线程。
     *
     * <p>内置工具（{@link ContextAwareToolHandler}）的治理元数据由代码自声明，与 {@code AgentScopeToolkitFactory}
     * 构造工具时一致，调用时同样不查 {@code ai_tool_catalog}；只有 callback 类工具才按目录解析与校验。
     */
    @Override
    public Mono<ToolInvocationResult> invoke(ToolInvocation invocation) {
        Objects.requireNonNull(invocation, "invocation 不能为空");
        var handler = handler(invocation.tool().name());
        if (handler != null) {
            return handler.invoke(invocation).subscribeOn(Schedulers.boundedElastic());
        }
        var definition = resolveOne(invocation.tool());
        if (definition.connectorAction()) {
            return Mono.error(new IllegalStateException("Connector 禁止绕过 ConnectorActionPort 调用"));
        }
        return Mono.fromCallable(
                        () -> {
                            var callback =
                                    registry.getCallback(invocation.tool().name())
                                            .orElseThrow(
                                                    () ->
                                                            new IllegalStateException(
                                                                    "工具 callback 未注册: "
                                                                            + invocation
                                                                                    .tool()
                                                                                    .name()));
                            // callback 在 boundedElastic 线程执行，没有请求的 SecurityContext：
                            // 以 InvocationContext 的受信 userId 绑定归属者，工具内 OperatorContext 才能取到委托用户。
                            final String output;
                            try (var ignored =
                                    PermissionExecutionContextHolder.useOwner(
                                            ownerId(invocation),
                                            "agent-tool:" + invocation.tool().name())) {
                                output =
                                        callback.call(
                                                JsonUtils.toJsonString(invocation.arguments()));
                            }
                            return new ToolInvocationResult(
                                    output,
                                    Map.of(
                                            "toolId", invocation.tool().toolId(),
                                            "toolVersion", invocation.tool().version()));
                        })
                .subscribeOn(Schedulers.boundedElastic());
    }

    /** InvocationContext 的 userId 是服务端冻结的认证用户 ID（数字字符串）。 */
    private static Long ownerId(ToolInvocation invocation) {
        var userId = invocation.context().userId().value();
        try {
            return Long.valueOf(userId);
        } catch (NumberFormatException failure) {
            throw new IllegalStateException("工具调用的 userId 不是有效用户 ID: " + userId, failure);
        }
    }

    /** 解析单个工具：版本与标识校验 → 目录元数据 → 内置处理器或 callback → schema。 */
    private ToolDefinition resolveOne(ToolRef ref) {
        Objects.requireNonNull(ref, "tool ref 不能为空");
        if (ref.version() != SUPPORTED_VERSION) {
            throw new IllegalArgumentException(
                    "仅支持工具定义版本 1: " + ref.toolId() + "@" + ref.version());
        }
        if (!ref.toolId().equals(ref.name())) {
            throw new IllegalArgumentException("P2 工具稳定标识必须等于 callback 名称: " + ref);
        }
        var entry =
                catalog.find(ref.toolId())
                        .orElseThrow(
                                () -> new IllegalArgumentException("工具目录不存在: " + ref.toolId()));
        requireEnabled(entry);
        var handler = handler(ref.name());
        var callback = registry.getCallback(ref.name()).orElse(null);
        if (handler == null && callback == null) {
            throw new IllegalStateException("工具执行器未注册: " + ref.name());
        }
        var schema = inputSchema(entry);
        if (connectorAction(entry)) {
            if (!(callback instanceof ConnectorToolCallback)) {
                throw new IllegalStateException(
                        "Connector 必须实现 ConnectorToolCallback: " + entry.toolName());
            }
            validateConnectorSchema(entry, schema);
        }
        var description =
                handler != null
                        ? handler.description()
                        : Objects.requireNonNullElse(
                                callback.getToolDefinition().description(), "");
        return new ToolDefinition(
                ref,
                description,
                schema,
                entry.source(),
                entry.permissionCode(),
                entry.readOnly(),
                entry.reversible(),
                entry.requireConfirm(),
                entry.idempotencyRequired());
    }

    private ContextAwareToolHandler handler(String toolName) {
        if (toolName == null) {
            return null;
        }
        return handlerIndex().get(toolName);
    }

    /**
     * 首次使用时按 orderedStream 顺序构建 toolName → 处理器索引，同名保留第一个。
     *
     * <p>不在构造器里解析 ObjectProvider，避免循环依赖；并发首次访问可能重复构建，结果一致，以 volatile 发布。
     */
    private Map<String, ContextAwareToolHandler> handlerIndex() {
        var index = handlerIndex;
        if (index == null) {
            var built = new LinkedHashMap<String, ContextAwareToolHandler>();
            handlers.orderedStream().forEach(h -> built.putIfAbsent(h.toolName(), h));
            index = Map.copyOf(built);
            handlerIndex = index;
        }
        return index;
    }

    /** 目录元数据自洽性校验：启用状态、只读与可撤销互斥、Connector 写动作必须幂等。 */
    private void requireEnabled(ToolCatalogEntry entry) {
        if (!entry.enabled()) {
            throw new IllegalStateException("工具未启用: " + entry.toolName());
        }
        if (entry.readOnly() && entry.reversible()) {
            throw new IllegalStateException("只读工具不能标记为可撤销写入: " + entry.toolName());
        }
        if (connectorAction(entry) && !entry.readOnly() && !entry.idempotencyRequired()) {
            throw new IllegalStateException(
                    "Connector 写动作必须声明 idempotency_required: " + entry.toolName());
        }
    }

    private void validateConnectorSchema(ToolCatalogEntry entry, Map<String, Object> schema) {
        validateNoReservedProperties(entry.toolName(), schema);
    }

    /** 递归下探嵌套 schema：去掉分隔符与大小写后比对，防止 credential_handle 等变体绕过。 */
    private void validateNoReservedProperties(String toolName, Object node) {
        if (node instanceof Map<?, ?> map) {
            var properties = map.get("properties");
            if (properties instanceof Map<?, ?> declared) {
                for (var key : declared.keySet()) {
                    var normalized =
                            key.toString().replaceAll("[^A-Za-z0-9]", "").toLowerCase(Locale.ROOT);
                    if (RESERVED_CONNECTOR_PARAMETERS.contains(normalized)) {
                        throw new IllegalStateException(
                                "Connector schema 禁止模型提供受信参数 " + key + ": " + toolName);
                    }
                }
            }
            map.values().forEach(value -> validateNoReservedProperties(toolName, value));
        } else if (node instanceof List<?> list) {
            list.forEach(value -> validateNoReservedProperties(toolName, value));
        }
    }

    /** 入参 schema 必须是顶层 object，否则模型无法生成合法 Function Calling 参数。 */
    private Map<String, Object> inputSchema(ToolCatalogEntry entry) {
        if (entry.inputSchema() == null || entry.inputSchema().isBlank()) {
            throw new IllegalStateException("工具缺少 input schema: " + entry.toolName());
        }
        var schema =
                JsonUtils.parseObject(
                        entry.inputSchema(), new TypeReference<Map<String, Object>>() {});
        if (schema == null || !"object".equals(schema.get("type"))) {
            throw new IllegalStateException(
                    "工具 input schema 必须是 JSON object schema: " + entry.toolName());
        }
        return schema;
    }

    /** MCP 与 Connector 来源统一按外部动作处理。 */
    private static boolean connectorAction(ToolCatalogEntry entry) {
        return "MCP".equalsIgnoreCase(entry.source())
                || "CONNECTOR".equalsIgnoreCase(entry.source());
    }
}
