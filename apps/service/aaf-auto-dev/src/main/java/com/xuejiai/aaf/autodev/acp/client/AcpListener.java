package com.xuejiai.aaf.autodev.acp.client;

import java.util.concurrent.CompletableFuture;

/**
 * 上层接收 agent 消息的回调。一个 {@link AcpClient} 对应一个进程、一个会话，监听器在连接时设定， 所以 {@code session/new}
 * 响应之前到达的更新也能被接收。
 */
public interface AcpListener {

    /**
     * 会话更新。在读线程上按到达顺序调用，不得阻塞，耗时工作转到其他线程。
     *
     * @param replay 是否为恢复会话时重放的历史，重放的内容不应再次落库
     */
    void onUpdate(String sessionId, boolean replay, AcpUpdate update);

    /**
     * 授权请求。在读线程上调用，不得阻塞；返回的结果完成后才会回应 agent，所以可以等人处理，等待期间更新照常接收。
     *
     * <p>agent 会一直等待回应。结果以异常结束时，按取消回应。
     */
    CompletableFuture<AcpPermissionOutcome> onPermission(AcpPermissionRequest request);

    /** 进程退出或连接关闭，只会调用一次。 */
    default void onClosed() {}
}
