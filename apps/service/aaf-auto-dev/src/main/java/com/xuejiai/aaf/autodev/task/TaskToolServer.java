package com.xuejiai.aaf.autodev.task;

import java.io.BufferedReader;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * 注入 kiro-cli 会话的 stdio MCP 服务，提供任务工具。作为独立进程运行，由 kiro-cli 启动。
 *
 * <p>它本身不处理任务：收到工具调用后，带着一次性令牌回调主进程的内部端点，把主进程的校验结果原样返回给 agent。校验失败时 agent 能看到原因并修正。
 *
 * <p>标准输出只能写协议消息，日志一律写标准错误。不使用 Spring 与日志框架，以便快速启动。环境变量：{@code AUTODEV_TOOL_URL}（回调地址）、{@code
 * AUTODEV_TOOL_TOKEN}（令牌）、{@code AUTODEV_TOOL_KIND}（{@code plan} 或 {@code exec}，决定列出哪个工具）。
 */
public final class TaskToolServer {

    private static final JsonMapper MAPPER = JsonMapper.shared();
    private static final String DEFAULT_PROTOCOL = "2024-11-05";
    private static final Duration CALL_TIMEOUT = Duration.ofSeconds(60);

    private TaskToolServer() {}

    public static void main(String[] args) throws IOException {
        var url = require("AUTODEV_TOOL_URL");
        var token = require("AUTODEV_TOOL_TOKEN");
        var planning = "plan".equals(System.getenv("AUTODEV_TOOL_KIND"));
        var http = HttpClient.newHttpClient();
        var out =
                new PrintStream(
                        new FileOutputStream(FileDescriptor.out), true, StandardCharsets.UTF_8);
        try (var reader =
                new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                var response = handle(line, planning, url, token, http);
                if (response != null) {
                    out.println(response.toString());
                }
            }
        }
    }

    /** 处理一行消息；通知没有响应，返回 {@code null}。 */
    private static ObjectNode handle(
            String line, boolean planning, String url, String token, HttpClient http) {
        JsonNode message;
        try {
            message = MAPPER.readTree(line);
        } catch (RuntimeException e) {
            return null;
        }
        var id = message.get("id");
        if (id == null) {
            return null;
        }
        var response = MAPPER.createObjectNode();
        response.put("jsonrpc", "2.0");
        response.set("id", id);
        var method = message.path("method").asString("");
        switch (method) {
            case "initialize" -> response.set("result", initializeResult(message.path("params")));
            case "tools/list" -> response.set("result", toolList(planning));
            case "tools/call" ->
                    response.set("result", callTool(message.path("params"), url, token, http));
            case "ping" -> response.putObject("result");
            default -> {
                var error = response.putObject("error");
                error.put("code", -32601);
                error.put("message", "未支持：" + method);
            }
        }
        return response;
    }

    private static ObjectNode initializeResult(JsonNode params) {
        var result = MAPPER.createObjectNode();
        result.put("protocolVersion", params.path("protocolVersion").asString(DEFAULT_PROTOCOL));
        result.putObject("capabilities").putObject("tools");
        var info = result.putObject("serverInfo");
        info.put("name", "aaf-dev-tasks");
        info.put("version", "1.0.0");
        return result;
    }

    private static ObjectNode toolList(boolean planning) {
        var result = MAPPER.createObjectNode();
        result.putArray("tools").add(planning ? proposeTool() : reportTool());
        return result;
    }

    private static ObjectNode proposeTool() {
        var tool = MAPPER.createObjectNode();
        tool.put("name", TaskToolBridge.TOOL_PROPOSE);
        tool.put("description", "提交拆分后的开发任务列表。规划时必须通过本工具提交，不要只在文字里描述。");
        var schema = tool.putObject("inputSchema");
        schema.put("type", "object");
        var item = schema.putObject("properties").putObject("tasks");
        item.put("type", "array");
        var task = item.putObject("items");
        task.put("type", "object");
        var properties = task.putObject("properties");
        properties.putObject("title").put("type", "string");
        properties.putObject("description").put("type", "string");
        properties.putObject("acceptance").put("type", "string");
        var kind = properties.putObject("kind");
        kind.put("type", "string");
        var kinds = kind.putArray("enum");
        for (var value : new String[] {"CONTRACT", "BACKEND", "FRONTEND", "DOC", "OTHER"}) {
            kinds.add(value);
        }
        properties
                .putObject("writeScope")
                .put("type", "array")
                .putObject("items")
                .put("type", "string");
        properties
                .putObject("dependsOn")
                .put("type", "array")
                .putObject("items")
                .put("type", "string");
        task.putArray("required").add("title").add("writeScope");
        schema.putArray("required").add("tasks");
        return tool;
    }

    private static ObjectNode reportTool() {
        var tool = MAPPER.createObjectNode();
        tool.put("name", TaskToolBridge.TOOL_REPORT);
        tool.put("description", "任务完成后汇报做了什么，以及遗留的问题。");
        var schema = tool.putObject("inputSchema");
        schema.put("type", "object");
        var properties = schema.putObject("properties");
        properties.putObject("summary").put("type", "string");
        properties
                .putObject("issues")
                .put("type", "array")
                .putObject("items")
                .put("type", "string");
        schema.putArray("required").add("summary");
        return tool;
    }

    /** 回调主进程。任何失败都作为工具错误返回，不让协议层出错。 */
    private static ObjectNode callTool(JsonNode params, String url, String token, HttpClient http) {
        var body = MAPPER.createObjectNode();
        body.put("token", token);
        body.put("tool", params.path("name").asString(""));
        body.set("arguments", params.path("arguments"));
        try {
            var request =
                    HttpRequest.newBuilder(URI.create(url))
                            .timeout(CALL_TIMEOUT)
                            .header("Content-Type", "application/json")
                            .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                            .build();
            var response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() / 100 != 2) {
                return toolResult("主进程拒绝了调用：HTTP " + response.statusCode(), true);
            }
            var payload = MAPPER.readTree(response.body());
            // 主进程统一包装的响应里，真正的结果在 data 里
            var data = payload.has("data") ? payload.get("data") : payload;
            return toolResult(data.path("text").asString(""), data.path("error").asBoolean(false));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return toolResult("调用被中断", true);
        } catch (IOException | RuntimeException e) {
            return toolResult("调用主进程失败：" + e.getMessage(), true);
        }
    }

    private static ObjectNode toolResult(String text, boolean error) {
        var result = MAPPER.createObjectNode();
        result.putArray("content").addObject().put("type", "text").put("text", text);
        result.put("isError", error);
        return result;
    }

    private static String require(String name) {
        var value = System.getenv(name);
        if (value == null || value.isBlank()) {
            System.err.println("缺少环境变量：" + name);
            System.exit(2);
        }
        return value;
    }
}
