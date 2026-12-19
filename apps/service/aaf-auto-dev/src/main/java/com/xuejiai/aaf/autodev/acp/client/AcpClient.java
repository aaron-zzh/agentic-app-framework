package com.xuejiai.aaf.autodev.acp.client;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.atomic.AtomicBoolean;

import com.xuejiai.aaf.autodev.acp.transport.AcpProcess;
import com.xuejiai.aaf.autodev.acp.transport.JsonRpcConnection;
import com.xuejiai.aaf.autodev.acp.transport.JsonRpcException;
import com.xuejiai.aaf.autodev.acp.transport.JsonRpcHandler;

import lombok.extern.slf4j.Slf4j;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * 一个 kiro-cli ACP 进程的客户端。一个进程对应一个会话，进程随会话结束而终止。
 *
 * <p>生命周期：{@link #start} 启动进程并开始读取 → {@link #initialize()} 握手 → {@link #newSession} 或 {@link
 * #loadSession} 得到会话 → 在 {@link AcpSession} 上发送指令 → {@link #close()} 终止进程。
 */
@Slf4j
public final class AcpClient implements AutoCloseable {

    private static final JsonMapper MAPPER = JsonMapper.shared();

    /** 授权请求必须关闭自动执行，否则 agent 不经确认直接执行工具，不会产生授权请求。 */
    private static final String AUTOPILOT = "autopilot";

    private static final String AUTOPILOT_OFF = "off";

    private final AcpProcess process;
    private final JsonRpcConnection connection;
    private final AcpListener listener;
    private final Duration promptTimeout;
    private final AtomicBoolean closedNotified = new AtomicBoolean();

    private AcpClient(
            AcpProcess process,
            JsonRpcConnection connection,
            AcpListener listener,
            Duration promptTimeout) {
        this.process = process;
        this.connection = connection;
        this.listener = listener;
        this.promptTimeout = promptTimeout;
    }

    /**
     * 用默认命令启动 kiro-cli，见 {@link AcpProcess#KIRO_COMMAND}。
     *
     * @param cwd 进程工作目录，通常是任务的 worktree
     * @param listener 接收更新与授权请求，在开始读取之前已注册
     * @param requestTimeout 一般请求的超时
     * @param promptTimeout 一轮指令的超时，一轮可能持续数分钟
     */
    public static AcpClient start(
            Path cwd, AcpListener listener, Duration requestTimeout, Duration promptTimeout)
            throws IOException {
        return start(
                AcpProcess.KIRO_COMMAND, cwd, Map.of(), listener, requestTimeout, promptTimeout);
    }

    /** 用指定命令启动，用于需要自定义可执行文件路径或参数的场景。 */
    public static AcpClient start(
            List<String> command,
            Path cwd,
            Map<String, String> environment,
            AcpListener listener,
            Duration requestTimeout,
            Duration promptTimeout)
            throws IOException {
        var router = new Router(listener);
        var process = AcpProcess.start(command, cwd, environment, router, requestTimeout);
        var client = new AcpClient(process, process.connection(), listener, promptTimeout);
        process.connection().closed().thenRun(client::notifyClosed);
        return client;
    }

    /** 握手。声明不提供文件系统和终端能力，agent 因此不会向客户端发起这类请求。 */
    public AcpAgentCapabilities initialize() {
        var params = MAPPER.createObjectNode();
        params.put("protocolVersion", 1);
        params.putObject("clientCapabilities");
        var info = params.putObject("clientInfo");
        info.put("name", "aaf-autodev");
        info.put("version", "1.0.0");
        var result = await(connection.request("initialize", params));
        var capabilities = result.path("agentCapabilities");
        var methods = new java.util.HashSet<String>();
        for (var method : capabilities.path("_meta").path("kiro").path("extensionMethods")) {
            if (method.isString()) {
                methods.add(method.asString());
            }
        }
        return new AcpAgentCapabilities(
                capabilities.path("loadSession").asBoolean(false), Set.copyOf(methods), result);
    }

    /**
     * 创建会话，并把 {@code autopilot} 设为 {@code off}。任何一步失败都会终止进程。
     *
     * @param cwd 会话工作目录，通常是任务的 worktree
     * @param mcpServers 注入的 MCP 服务，如任务工具
     */
    public AcpSession newSession(Path cwd, List<AcpMcpServer> mcpServers) {
        var params = MAPPER.createObjectNode();
        params.put("cwd", cwd.toString());
        params.set("mcpServers", mcpServersNode(mcpServers));
        return openSession("session/new", params, null);
    }

    /**
     * 恢复会话，并确认 {@code autopilot} 为 {@code off}。重放的历史经 {@link AcpListener#onUpdate} 送达，带 {@code
     * replay} 标记。{@code mcpServers} 不随会话保存，必须重新传入。
     */
    public AcpSession loadSession(String sessionId, Path cwd, List<AcpMcpServer> mcpServers) {
        var params = MAPPER.createObjectNode();
        params.put("sessionId", sessionId);
        params.put("cwd", cwd.toString());
        params.set("mcpServers", mcpServersNode(mcpServers));
        return openSession("session/load", params, sessionId);
    }

    /** 列出指定目录下 agent 保存的会话 ID。 */
    public List<String> listSessions(Path cwd) {
        var params = MAPPER.createObjectNode();
        params.put("cwd", cwd.toString());
        var result = await(connection.request("session/list", params));
        var ids = new ArrayList<String>();
        for (var session : result.path("sessions")) {
            var id = AcpMessages.text(session, "sessionId");
            if (id != null) {
                ids.add(id);
            }
        }
        return List.copyOf(ids);
    }

    public long pid() {
        return process.pid();
    }

    public boolean isAlive() {
        return process.isAlive();
    }

    /** 终止进程及其后代进程。 */
    @Override
    public void close() {
        process.close();
    }

    // -------- 内部 --------

    private AcpSession openSession(String method, ObjectNode params, String knownSessionId) {
        try {
            var result = await(connection.request(method, params));
            var sessionId =
                    knownSessionId != null ? knownSessionId : AcpMessages.text(result, "sessionId");
            if (sessionId == null) {
                throw new AcpException(method + " 的响应里没有 sessionId");
            }
            var session = new AcpSession(sessionId, connection, promptTimeout);
            session.applyInitialState(result);
            forceSupervised(session, result);
            return session;
        } catch (RuntimeException e) {
            // 没能确认处于受控状态的会话不能继续使用
            process.close();
            throw e;
        }
    }

    /** 关闭自动执行。配置项不存在、设置失败、回读不是 off，都视为失败，不降级继续。 */
    private void forceSupervised(AcpSession session, JsonNode openResult) {
        var current = optionValue(openResult.path("configOptions"), AUTOPILOT);
        if (current == null) {
            throw new AcpException("agent 没有 autopilot 配置项，无法保证授权请求生效");
        }
        if (AUTOPILOT_OFF.equals(current)) {
            return;
        }
        var options = session.setConfigOption(AUTOPILOT, AUTOPILOT_OFF);
        var confirmed = optionValue(options, AUTOPILOT);
        if (!AUTOPILOT_OFF.equals(confirmed)) {
            throw new AcpException("autopilot 未能设为 off，当前值：" + confirmed);
        }
    }

    /** 在配置项列表里找指定 id 的当前值，找不到返回 {@code null}。 */
    static String optionValue(JsonNode configOptions, String configId) {
        for (var option : configOptions) {
            if (configId.equals(AcpMessages.text(option, "id"))) {
                return AcpMessages.text(option, "currentValue");
            }
        }
        return null;
    }

    private static ObjectNode mcpServersEntry(AcpMcpServer server) {
        var node = MAPPER.createObjectNode();
        node.put("name", server.name());
        node.put("command", server.command());
        var args = node.putArray("args");
        server.args().forEach(args::add);
        var env = node.putArray("env");
        server.env()
                .forEach(
                        (name, value) -> {
                            var entry = env.addObject();
                            entry.put("name", name);
                            entry.put("value", value);
                        });
        return node;
    }

    private static JsonNode mcpServersNode(List<AcpMcpServer> servers) {
        var array = MAPPER.createArrayNode();
        if (servers != null) {
            servers.forEach(server -> array.add(mcpServersEntry(server)));
        }
        return array;
    }

    private void notifyClosed() {
        if (closedNotified.compareAndSet(false, true)) {
            try {
                listener.onClosed();
            } catch (RuntimeException e) {
                log.error("处理连接关闭回调失败", e);
            }
        }
    }

    /** 同步等待请求结果，把等待中的包装异常还原成 {@link JsonRpcException}。 */
    static JsonNode await(CompletableFuture<JsonNode> future) {
        try {
            return future.join();
        } catch (CompletionException e) {
            if (e.getCause() instanceof RuntimeException cause) {
                throw cause;
            }
            throw e;
        }
    }

    /** 把读线程上的消息分发给监听器，隔离监听器的异常，并为不认识的授权请求兜底拒绝。 */
    private static final class Router implements JsonRpcHandler {

        private final AcpListener listener;

        Router(AcpListener listener) {
            this.listener = listener;
        }

        @Override
        public void onNotification(String method, JsonNode params) {
            if (!"session/update".equals(method)) {
                return;
            }
            var update = params.path("update");
            try {
                listener.onUpdate(
                        AcpMessages.text(params, "sessionId"),
                        AcpMessages.isReplay(update),
                        AcpMessages.parseUpdate(update));
            } catch (RuntimeException e) {
                // 监听器的异常不能中断读取，否则后续更新全部丢失
                log.error("处理会话更新失败", e);
            }
        }

        @Override
        public CompletableFuture<JsonNode> onRequest(String method, JsonNode params) {
            if (!"session/request_permission".equals(method)) {
                return null;
            }
            var parsed = AcpMessages.parsePermission(params);
            if (parsed.isEmpty()) {
                return CompletableFuture.completedFuture(unknownPermissionResponse(params));
            }
            var request = parsed.get();
            CompletableFuture<AcpPermissionOutcome> outcome;
            try {
                outcome = listener.onPermission(request);
            } catch (RuntimeException e) {
                log.error("处理授权请求失败：askId={}", request.askId(), e);
                return CompletableFuture.completedFuture(cancelledResponse());
            }
            return outcome.handle(
                    (value, error) -> {
                        if (error != null || value == null) {
                            log.warn("授权请求没有得到结果，按取消回应：askId={}", request.askId());
                            return cancelledResponse();
                        }
                        return toResponse(validated(request, value));
                    });
        }

        /** 回应的选项必须来自请求。上层给了不存在的选项，按取消处理，不自行构造选项。 */
        private static AcpPermissionOutcome validated(
                AcpPermissionRequest request, AcpPermissionOutcome outcome) {
            if (outcome instanceof AcpPermissionOutcome.Selected selected
                    && request.options().stream()
                            .noneMatch(option -> selected.optionId().equals(option.optionId()))) {
                log.warn(
                        "回应的选项不在请求的选项列表里，按取消处理：askId={}, optionId={}",
                        request.askId(),
                        selected.optionId());
                return new AcpPermissionOutcome.Cancelled();
            }
            return outcome;
        }

        /** 不认识的授权请求不交给上层：能一次性拒绝就拒绝，否则取消。 */
        private static JsonNode unknownPermissionResponse(JsonNode params) {
            log.warn("收到无法识别的授权请求，已拒绝：{}", params.path("toolCall").path("title"));
            for (var option : params.path("options")) {
                if (AcpPermissionRequest.REJECT_ONCE.equals(AcpMessages.text(option, "kind"))) {
                    var optionId = AcpMessages.text(option, "optionId");
                    return toResponse(new AcpPermissionOutcome.Selected(optionId));
                }
            }
            return cancelledResponse();
        }

        private static JsonNode cancelledResponse() {
            return toResponse(new AcpPermissionOutcome.Cancelled());
        }

        private static JsonNode toResponse(AcpPermissionOutcome outcome) {
            var result = MAPPER.createObjectNode();
            var node = result.putObject("outcome");
            switch (outcome) {
                case AcpPermissionOutcome.Selected selected -> {
                    node.put("outcome", "selected");
                    node.put("optionId", selected.optionId());
                }
                case AcpPermissionOutcome.Cancelled cancelled -> node.put("outcome", "cancelled");
            }
            return result;
        }
    }
}
