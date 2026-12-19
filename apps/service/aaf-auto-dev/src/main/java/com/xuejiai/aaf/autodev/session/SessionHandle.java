package com.xuejiai.aaf.autodev.session;

import com.xuejiai.aaf.autodev.acp.client.AcpClient;
import com.xuejiai.aaf.autodev.acp.client.AcpSession;

/** 一个运行中的会话：对应一个 kiro-cli 进程。由 {@link DevSessionService} 创建，也只通过它操作。 */
public final class SessionHandle {

    private final long taskId;
    private final long sessionId;
    private final AcpClient client;
    private final AcpSession session;
    private final SessionListener listener;

    SessionHandle(
            long taskId,
            long sessionId,
            AcpClient client,
            AcpSession session,
            SessionListener listener) {
        this.taskId = taskId;
        this.sessionId = sessionId;
        this.client = client;
        this.session = session;
        this.listener = listener;
    }

    public long taskId() {
        return taskId;
    }

    /** 库里的会话 ID。 */
    public long sessionId() {
        return sessionId;
    }

    /** kiro-cli 的会话 ID。 */
    public String acpSessionId() {
        return session.id();
    }

    public boolean isAlive() {
        return client.isAlive();
    }

    AcpClient client() {
        return client;
    }

    AcpSession session() {
        return session;
    }

    SessionListener listener() {
        return listener;
    }
}
