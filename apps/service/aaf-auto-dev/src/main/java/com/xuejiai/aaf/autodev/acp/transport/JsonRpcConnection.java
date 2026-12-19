package com.xuejiai.aaf.autodev.acp.transport;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

import lombok.extern.slf4j.Slf4j;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * 换行分隔的 JSON-RPC 2.0 连接：每行一个 JSON 对象。
 *
 * <p>只依赖输入输出流，不依赖进程和 Spring，可单独实例化。
 *
 * <ul>
 *   <li>请求与响应按 {@code id} 关联，带超时。
 *   <li>对端的通知在读线程上按到达顺序分发；对端的请求交给 {@link JsonRpcHandler}，结果完成后才回应，读线程不等待。
 *   <li>连接关闭（对端关闭输出、读取失败或主动关闭）时，所有等待中的请求立即失败，不会永久等待。
 * </ul>
 */
@Slf4j
public final class JsonRpcConnection implements AutoCloseable {

    private static final JsonMapper MAPPER = JsonMapper.shared();

    /** 所有连接共用的超时定时器，单个守护线程。 */
    private static final ScheduledExecutorService TIMER =
            Executors.newSingleThreadScheduledExecutor(
                    runnable -> {
                        var thread = new Thread(runnable, "jsonrpc-timeout");
                        thread.setDaemon(true);
                        return thread;
                    });

    private final OutputStream out;
    private final BufferedReader in;
    private final JsonRpcHandler handler;
    private final Duration defaultTimeout;
    private final AtomicLong nextId = new AtomicLong(1);
    private final Map<Long, CompletableFuture<JsonNode>> pending = new ConcurrentHashMap<>();
    private final AtomicBoolean closed = new AtomicBoolean();
    private final CompletableFuture<Void> closeFuture = new CompletableFuture<>();
    private final Object writeLock = new Object();
    private Thread reader;

    /**
     * @param input 对端输出，按行读取
     * @param output 对端输入，按行写入
     * @param handler 对端主动消息的处理器
     * @param defaultTimeout 请求默认超时
     */
    public JsonRpcConnection(
            InputStream input,
            OutputStream output,
            JsonRpcHandler handler,
            Duration defaultTimeout) {
        this.in = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8));
        this.out = output;
        this.handler = handler == null ? JsonRpcHandler.NONE : handler;
        this.defaultTimeout = defaultTimeout;
    }

    /** 开始读取。必须在注册好处理器之后调用，实时更新不会被缓存。 */
    public JsonRpcConnection start() {
        reader = Thread.ofVirtual().name("jsonrpc-reader").start(this::readLoop);
        return this;
    }

    /** 发送请求并等待结果，使用默认超时。 */
    public CompletableFuture<JsonNode> request(String method, JsonNode params) {
        return request(method, params, defaultTimeout);
    }

    /** 发送请求。超时、连接关闭、对端返回错误响应时，结果都以 {@link JsonRpcException} 失败。 */
    public CompletableFuture<JsonNode> request(String method, JsonNode params, Duration timeout) {
        var result = new CompletableFuture<JsonNode>();
        if (closed.get()) {
            result.completeExceptionally(closedError());
            return result;
        }
        long id = nextId.getAndIncrement();
        // 先登记再写出，避免响应先于登记到达
        pending.put(id, result);
        // 超时由定时任务完成 result，调用方只会看到 JsonRpcException；正常完成时取消定时任务，避免积压
        var timeoutTask =
                TIMER.schedule(
                        () -> {
                            var timeoutError =
                                    new JsonRpcException(
                                            JsonRpcException.TIMEOUT, "请求超时：" + method);
                            if (result.completeExceptionally(timeoutError)) {
                                log.warn("JSON-RPC 请求超时：method={}, id={}", method, id);
                            }
                        },
                        timeout.toMillis(),
                        TimeUnit.MILLISECONDS);
        // 无论怎样完成，都要从等待表移除并取消定时任务
        result.whenComplete(
                (value, error) -> {
                    pending.remove(id);
                    timeoutTask.cancel(false);
                });
        // 登记之后再查一次：若登记前后恰好发生关闭，shutdown 可能已经遍历过等待表
        if (closed.get()) {
            result.completeExceptionally(closedError());
            return result;
        }
        var message = MAPPER.createObjectNode();
        message.put("jsonrpc", "2.0");
        message.put("id", id);
        message.put("method", method);
        if (params != null) {
            message.set("params", params);
        }
        try {
            write(message);
        } catch (IOException e) {
            result.completeExceptionally(
                    new JsonRpcException(JsonRpcException.CLOSED, "写入失败：" + e.getMessage()));
        }
        return result;
    }

    /** 发送通知，不等待回应。 */
    public void notify(String method, JsonNode params) {
        if (closed.get()) {
            return;
        }
        var message = MAPPER.createObjectNode();
        message.put("jsonrpc", "2.0");
        message.put("method", method);
        if (params != null) {
            message.set("params", params);
        }
        try {
            write(message);
        } catch (IOException e) {
            log.warn("JSON-RPC 通知写入失败：method={}, error={}", method, e.getMessage());
        }
    }

    /** 连接关闭后完成。 */
    public CompletableFuture<Void> closed() {
        return closeFuture;
    }

    /** 关闭连接，等待中的请求以 {@link JsonRpcException#CLOSED} 失败。不负责终止对端进程。 */
    @Override
    public void close() {
        shutdown();
        if (reader != null) {
            reader.interrupt();
        }
        try {
            in.close();
        } catch (IOException ignored) {
            // 关闭时的读取端异常没有处理价值
        }
        try {
            out.close();
        } catch (IOException ignored) {
            // 同上
        }
    }

    private void readLoop() {
        try {
            String line;
            while ((line = in.readLine()) != null) {
                if (!line.isBlank()) {
                    dispatch(line);
                }
            }
        } catch (IOException e) {
            if (!closed.get()) {
                log.warn("JSON-RPC 读取失败：{}", e.getMessage());
            }
        } finally {
            shutdown();
        }
    }

    private void dispatch(String line) {
        JsonNode message;
        try {
            message = MAPPER.readTree(line);
        } catch (RuntimeException e) {
            log.warn("忽略无法解析的输出行：{}", abbreviate(line));
            return;
        }
        if (message == null || !message.isObject()) {
            log.warn("忽略非对象的输出行：{}", abbreviate(line));
            return;
        }
        var method = message.get("method");
        var id = message.get("id");
        boolean hasId = id != null && !id.isNull();
        if (method != null && method.isString()) {
            if (hasId) {
                handleRequest(id, method.asString(), message.path("params"));
            } else {
                handleNotification(method.asString(), message.path("params"));
            }
        } else if (hasId) {
            handleResponse(id, message);
        } else {
            log.warn("忽略无法识别的消息：{}", abbreviate(line));
        }
    }

    private void handleNotification(String method, JsonNode params) {
        try {
            handler.onNotification(method, params);
        } catch (RuntimeException e) {
            // 处理器的异常不能中断读取，否则后续所有消息都会丢失
            log.error("处理通知失败：method={}", method, e);
        }
    }

    private void handleRequest(JsonNode id, String method, JsonNode params) {
        CompletableFuture<JsonNode> result;
        try {
            result = handler.onRequest(method, params);
        } catch (RuntimeException e) {
            log.error("处理请求失败：method={}", method, e);
            respondError(id, JsonRpcException.INTERNAL_ERROR, String.valueOf(e.getMessage()));
            return;
        }
        if (result == null) {
            respondError(id, JsonRpcException.METHOD_NOT_FOUND, "未支持：" + method);
            return;
        }
        result.whenComplete(
                (value, error) -> {
                    if (error == null) {
                        respondResult(id, value);
                        return;
                    }
                    var cause =
                            error instanceof CompletionException && error.getCause() != null
                                    ? error.getCause()
                                    : error;
                    if (cause instanceof JsonRpcException rpc) {
                        respondError(id, rpc.code(), rpc.getMessage());
                    } else {
                        log.error("请求处理失败：method={}", method, cause);
                        respondError(
                                id,
                                JsonRpcException.INTERNAL_ERROR,
                                String.valueOf(cause.getMessage()));
                    }
                });
    }

    private void handleResponse(JsonNode id, JsonNode message) {
        if (!id.canConvertToLong()) {
            log.warn("忽略 id 不是整数的响应：{}", id);
            return;
        }
        var future = pending.remove(id.longValue());
        if (future == null) {
            // 已超时或已取消，响应迟到
            log.debug("忽略无人等待的响应：id={}", id.longValue());
            return;
        }
        var error = message.get("error");
        if (error != null && !error.isNull()) {
            future.completeExceptionally(
                    new JsonRpcException(
                            error.path("code").asInt(JsonRpcException.INTERNAL_ERROR),
                            error.path("message").asString("未知错误"),
                            error.get("data")));
        } else {
            var result = message.get("result");
            future.complete(result == null ? MAPPER.nullNode() : result);
        }
    }

    private void respondResult(JsonNode id, JsonNode result) {
        var message = MAPPER.createObjectNode();
        message.put("jsonrpc", "2.0");
        message.set("id", id);
        message.set("result", result == null ? MAPPER.nullNode() : result);
        send(message);
    }

    private void respondError(JsonNode id, int code, String text) {
        var message = MAPPER.createObjectNode();
        message.put("jsonrpc", "2.0");
        message.set("id", id);
        var error = message.putObject("error");
        error.put("code", code);
        error.put("message", text);
        send(message);
    }

    private void send(ObjectNode message) {
        try {
            write(message);
        } catch (IOException e) {
            log.warn("JSON-RPC 回应写入失败：{}", e.getMessage());
        }
    }

    /** 写出一行。多个线程会同时写（请求、通知、回应），所以串行化。 */
    private void write(ObjectNode message) throws IOException {
        var bytes = (MAPPER.writeValueAsString(message) + "\n").getBytes(StandardCharsets.UTF_8);
        synchronized (writeLock) {
            out.write(bytes);
            out.flush();
        }
    }

    private void shutdown() {
        if (!closed.compareAndSet(false, true)) {
            return;
        }
        var error = closedError();
        // 先取出再逐个失败，失败回调里可能再发请求
        for (var id : pending.keySet()) {
            var future = pending.remove(id);
            if (future != null) {
                future.completeExceptionally(error);
            }
        }
        closeFuture.complete(null);
    }

    private static JsonRpcException closedError() {
        return new JsonRpcException(JsonRpcException.CLOSED, "连接已关闭");
    }

    private static String abbreviate(String line) {
        return line.length() <= 200 ? line : line.substring(0, 200) + "…";
    }
}
