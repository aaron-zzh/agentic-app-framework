package com.xuejiai.aaf.autodev.acp.transport;

import java.util.concurrent.CompletableFuture;

import tools.jackson.databind.JsonNode;

/** 处理对端主动发来的消息。两个方法都在读线程上调用，必须快速返回。 */
public interface JsonRpcHandler {

    /**
     * 处理通知。同一连接上的通知按到达顺序依次调用，处理器不得阻塞；耗时工作自行转到其他线程。
     *
     * @param method 方法名
     * @param params 参数，可能为空节点
     */
    void onNotification(String method, JsonNode params);

    /**
     * 处理请求。返回的结果完成后，连接才回应对端；等待期间读线程继续工作，所以可以等人处理。
     *
     * @return 结果；返回 {@code null} 表示不支持该方法，连接回应 {@code -32601}。未完成就失败的结果以内部错误回应
     */
    CompletableFuture<JsonNode> onRequest(String method, JsonNode params);

    /** 不处理任何消息的处理器：通知忽略，请求一律回应不支持。 */
    JsonRpcHandler NONE =
            new JsonRpcHandler() {
                @Override
                public void onNotification(String method, JsonNode params) {}

                @Override
                public CompletableFuture<JsonNode> onRequest(String method, JsonNode params) {
                    return null;
                }
            };
}
