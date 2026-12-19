package com.xuejiai.aaf.autodev.acp.client;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;

import com.xuejiai.aaf.autodev.acp.transport.JsonRpcConnection;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 一个 ACP 会话的句柄。会话更新与授权请求不在这里，由 {@link AcpListener} 接收。 */
public final class AcpSession {

    private static final JsonMapper MAPPER = JsonMapper.shared();

    private final String sessionId;
    private final JsonRpcConnection connection;
    private final Duration promptTimeout;
    private volatile List<String> availableModes = List.of();
    private volatile JsonNode configOptions = MAPPER.createArrayNode();

    AcpSession(String sessionId, JsonRpcConnection connection, Duration promptTimeout) {
        this.sessionId = sessionId;
        this.connection = connection;
        this.promptTimeout = promptTimeout;
    }

    /** kiro-cli 的会话 ID，恢复时使用。 */
    public String id() {
        return sessionId;
    }

    /** 可选的角色，工作区 {@code .kiro/agents} 里的自定义 agent 也在其中。 */
    public List<String> availableModes() {
        return availableModes;
    }

    /** 最近一次读到的配置项，如模型、推理强度。 */
    public JsonNode configOptions() {
        return configOptions;
    }

    /**
     * 发送一轮指令。以响应作为本轮结束的依据，不依赖 {@code turn_end} 更新。
     *
     * @return 结束原因，如 {@code end_turn}、{@code cancelled}
     */
    public CompletableFuture<String> prompt(String text) {
        var params = MAPPER.createObjectNode();
        params.put("sessionId", sessionId);
        var content = params.putArray("prompt").addObject();
        content.put("type", "text");
        content.put("text", text);
        return connection
                .request("session/prompt", params, promptTimeout)
                .thenApply(result -> result.path("stopReason").asString("unknown"));
    }

    /** 取消当前一轮。它是通知，不等待回应；本轮会以 {@code cancelled} 结束。 */
    public void cancel() {
        var params = MAPPER.createObjectNode();
        params.put("sessionId", sessionId);
        connection.notify("session/cancel", params);
    }

    /** 切换角色。{@code modeId} 必须在 {@link #availableModes()} 里。 */
    public void setMode(String modeId) {
        var params = MAPPER.createObjectNode();
        params.put("sessionId", sessionId);
        params.put("modeId", modeId);
        AcpClient.await(connection.request("session/set_mode", params));
    }

    /**
     * 设置配置项，如 {@code model}、{@code effortLevel}。
     *
     * @return 设置后的完整配置项列表
     */
    public JsonNode setConfigOption(String configId, String value) {
        var params = MAPPER.createObjectNode();
        params.put("sessionId", sessionId);
        params.put("configId", configId);
        params.put("value", value);
        var result = AcpClient.await(connection.request("session/set_config_option", params));
        var options = result.path("configOptions");
        if (options.isArray()) {
            this.configOptions = options;
        }
        return options;
    }

    /** 记录 {@code session/new} 或 {@code session/load} 返回的角色与配置项。 */
    void applyInitialState(JsonNode result) {
        var modes = new ArrayList<String>();
        for (var mode : result.path("modes").path("availableModes")) {
            var id = AcpMessages.text(mode, "id");
            if (id != null) {
                modes.add(id);
            }
        }
        this.availableModes = List.copyOf(modes);
        var options = result.path("configOptions");
        if (options.isArray()) {
            this.configOptions = options;
        }
    }
}
