package com.xuejiai.aaf.autodev.session;

import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.autodev.acp.client.AcpPermissionOutcome;
import com.xuejiai.aaf.autodev.acp.client.AcpPermissionRequest;

/**
 * 保存等待人处理的授权请求。agent 在收到回应之前一直等待，所以每条待处理的请求对应一个未完成的 future，人决定后完成它。
 *
 * <p>只在内存里，进程重启后失效；库里仍为待处理的记录由会话中断流程处理。
 */
@Component
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
final class PermissionBroker {

    /** 一条待处理的请求。 */
    record Pending(
            long permissionId,
            long sessionId,
            SessionListener listener,
            AcpPermissionRequest request,
            CompletableFuture<AcpPermissionOutcome> outcome) {}

    private final ConcurrentHashMap<Long, Pending> pending = new ConcurrentHashMap<>();

    void register(Pending request) {
        pending.put(request.permissionId(), request);
    }

    Optional<Pending> peek(long permissionId) {
        return Optional.ofNullable(pending.get(permissionId));
    }

    /** 取走并移除，之后由调用方负责完成它。 */
    Optional<Pending> take(long permissionId) {
        return Optional.ofNullable(pending.remove(permissionId));
    }

    /** 取走某个会话的全部待处理请求。 */
    List<Pending> takeAll(long sessionId) {
        var taken =
                pending.values().stream().filter(item -> item.sessionId() == sessionId).toList();
        taken.forEach(item -> pending.remove(item.permissionId()));
        return taken;
    }

    int count(long sessionId) {
        return (int)
                pending.values().stream().filter(item -> item.sessionId() == sessionId).count();
    }
}
