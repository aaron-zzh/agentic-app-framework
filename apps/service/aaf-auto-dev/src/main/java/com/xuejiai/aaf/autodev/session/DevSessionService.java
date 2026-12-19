package com.xuejiai.aaf.autodev.session;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.autodev.acp.client.AcpClient;
import com.xuejiai.aaf.autodev.acp.client.AcpMcpServer;
import com.xuejiai.aaf.autodev.acp.client.AcpPermissionOutcome;
import com.xuejiai.aaf.autodev.acp.client.AcpPermissionRequest;
import com.xuejiai.aaf.autodev.model.DevProject;
import com.xuejiai.aaf.autodev.model.DevSession;
import com.xuejiai.aaf.autodev.model.DevTask;
import com.xuejiai.aaf.autodev.model.PermissionDecision;
import com.xuejiai.aaf.autodev.model.SessionStatus;
import com.xuejiai.aaf.autodev.model.TaskKind;
import com.xuejiai.aaf.autodev.repository.DevEventRepository;
import com.xuejiai.aaf.autodev.repository.DevPermissionRepository;
import com.xuejiai.aaf.autodev.repository.DevSessionRepository;
import com.xuejiai.aaf.autodev.workspace.WorkspaceInfo;
import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import tools.jackson.databind.JsonNode;

/**
 * 任务会话的生命周期：启动或恢复 kiro-cli 进程、发送指令、取消、结束，以及处理人对授权请求的决定。
 *
 * <p>一个会话对应一个进程。{@link #start} 和 {@link #resume} 要等进程冷启动，约 20 秒，调用方应在虚拟线程里调用。会话只负责会话和事件，任务状态由
 * {@link SessionCallbacks} 的实现方变更。
 */
@Slf4j
@Service
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevSessionService {

    /** 握手、建会话等一般请求的超时。冷启动实测 initialize 约 17 秒。 */
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(90);

    /** 一轮指令的超时，一轮可能持续很久。 */
    private static final Duration PROMPT_TIMEOUT = Duration.ofHours(1);

    /** 结束会话时等待事件落库的上限。 */
    private static final Duration DRAIN_TIMEOUT = Duration.ofSeconds(10);

    private static final String CONFIG_MODEL = "model";

    private final DevSessionRepository sessions;
    private final DevEventRepository events;
    private final DevPermissionRepository permissions;
    private final PermissionBroker broker;
    private final ApplicationEventPublisher publisher;

    /**
     * 启动进程并创建新会话。任何一步失败都会终止进程。
     *
     * @param mcpServers 注入会话的 MCP 服务，如任务工具；这些服务名下的工具自动放行
     */
    public SessionHandle start(
            DevProject project,
            DevTask task,
            WorkspaceInfo workspace,
            List<AcpMcpServer> mcpServers,
            SessionCallbacks callbacks) {
        var listener = newListener(project, task, workspace, mcpServers, callbacks);
        var cwd = Path.of(workspace.path());
        var client = launch(cwd, listener);
        try {
            client.initialize();
            var session = client.newSession(cwd, mcpServers);
            var stored =
                    sessions.insert(
                            task.id(), session.id(), null, modelOf(session.configOptions()));
            listener.bind(stored);
            return new SessionHandle(task.id(), stored.id(), client, session, listener);
        } catch (RuntimeException e) {
            client.close();
            throw e;
        }
    }

    /**
     * 恢复此前的会话，上下文保留，不自动重发上一条指令。MCP 服务不随会话保存，必须重新传入。
     *
     * <p>kiro-cli 的会话 ID 在库里唯一，所以复用原来的会话记录，状态改回进行中。
     */
    public SessionHandle resume(
            DevSession previous,
            DevProject project,
            DevTask task,
            WorkspaceInfo workspace,
            List<AcpMcpServer> mcpServers,
            SessionCallbacks callbacks) {
        var listener = newListener(project, task, workspace, mcpServers, callbacks);
        // 重放的历史在 loadSession 期间到达，监听器要先绑定，重放内容会被丢弃
        listener.bind(previous);
        var cwd = Path.of(workspace.path());
        var client = launch(cwd, listener);
        try {
            client.initialize();
            var session = client.loadSession(previous.acpSessionId(), cwd, mcpServers);
            setStatus(previous.id(), SessionStatus.ACTIVE, null);
            return new SessionHandle(task.id(), previous.id(), client, session, listener);
        } catch (RuntimeException e) {
            client.close();
            throw e;
        }
    }

    /**
     * 发送一轮指令。返回的结果在本轮结束时完成，值是结束原因；轮次出错时异常完成。
     *
     * <p>本轮的事件在结果完成之前已排入落库队列，任务层通过 {@link SessionCallbacks#onTurnEnd} 得知结束。
     */
    public CompletableFuture<String> prompt(SessionHandle handle, String text) {
        handle.listener().recordUserMessage(text);
        return handle.session()
                .prompt(text)
                .whenComplete(
                        (reason, error) -> {
                            var stopReason = error == null ? reason : "error";
                            handle.listener().finishTurn(stopReason);
                            recordStopReason(handle, stopReason);
                        });
    }

    /** 取消当前一轮：先回应所有待处理的授权请求为取消，再通知 agent 取消，本轮以 {@code cancelled} 结束。 */
    public void cancel(SessionHandle handle) {
        handle.listener().cancelPending();
        handle.session().cancel();
    }

    /** 结束会话：终止进程，确认事件落库，记录终态。可重复调用。 */
    public void end(SessionHandle handle, SessionStatus status, String reason) {
        handle.client().close();
        try {
            handle.listener().idle().get(DRAIN_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            log.warn("等待会话事件落库失败：sessionId={}", handle.sessionId(), e);
        }
        setStatus(handle.sessionId(), status, reason);
    }

    /**
     * 人对待处理的授权请求作决定。只能选 agent 提供的一次性选项，不接受「总是」类选项。
     *
     * @param optionId 请求里某个一次性选项的 ID
     * @param decidedBy 决定人的用户 ID
     */
    public void decidePermission(long permissionId, String optionId, String decidedBy) {
        var pending =
                broker.peek(permissionId)
                        .orElseThrow(() -> new BusinessException(409, "授权请求已处理，或会话已结束"));
        var option =
                pending.request().options().stream()
                        .filter(item -> item.optionId().equals(optionId))
                        .findFirst()
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.BAD_REQUEST,
                                                "选项不在请求提供的列表里：" + optionId));
        var kind = option.kind() == null ? "" : option.kind();
        var decision =
                switch (kind) {
                    case AcpPermissionRequest.ALLOW_ONCE -> PermissionDecision.ALLOWED;
                    case AcpPermissionRequest.REJECT_ONCE -> PermissionDecision.DENIED;
                    default ->
                            throw new BusinessException(
                                    GlobalErrorCode.BAD_REQUEST, "只能选择一次性的允许或拒绝");
                };
        permissions
                .decide(permissionId, decision, decidedBy, optionId)
                .orElseThrow(() -> new BusinessException(409, "授权请求已处理"));
        broker.take(permissionId)
                .ifPresent(
                        taken -> {
                            taken.outcome().complete(new AcpPermissionOutcome.Selected(optionId));
                            taken.listener()
                                    .permissionDecided(
                                            taken.permissionId(),
                                            taken.request(),
                                            decision,
                                            decidedBy);
                        });
    }

    private SessionListener newListener(
            DevProject project,
            DevTask task,
            WorkspaceInfo workspace,
            List<AcpMcpServer> mcpServers,
            SessionCallbacks callbacks) {
        var context =
                new TaskContext(
                        Path.of(workspace.path()),
                        task.writeScope(),
                        task.kind() == TaskKind.PLAN,
                        project.verifyCommands(),
                        Set.copyOf(mcpServers.stream().map(AcpMcpServer::name).toList()));
        return new SessionListener(
                task.id(), context, events, sessions, permissions, broker, callbacks, publisher);
    }

    /** 配置项里当前的模型，没有时为空。 */
    private static String modelOf(JsonNode configOptions) {
        for (var option : configOptions) {
            if (CONFIG_MODEL.equals(option.path("id").asString(null))) {
                return option.path("currentValue").asString(null);
            }
        }
        return null;
    }

    private AcpClient launch(Path cwd, SessionListener listener) {
        try {
            return AcpClient.start(cwd, listener, REQUEST_TIMEOUT, PROMPT_TIMEOUT);
        } catch (IOException e) {
            throw new BusinessException(
                    GlobalErrorCode.INTERNAL_SERVER_ERROR, "无法启动 kiro-cli：" + e.getMessage());
        }
    }

    private void recordStopReason(SessionHandle handle, String stopReason) {
        sessions.findById(handle.sessionId())
                .filter(stored -> stored.status() == SessionStatus.ACTIVE)
                .ifPresent(stored -> setStatus(stored.id(), SessionStatus.ACTIVE, stopReason));
    }

    /** 按最新版本号更新状态；与其他更新冲突时重读一次再试。 */
    private void setStatus(long sessionId, SessionStatus status, String reason) {
        for (var attempt = 0; attempt < 2; attempt++) {
            var stored = sessions.findById(sessionId).orElse(null);
            if (stored == null) {
                return;
            }
            try {
                sessions.updateStatus(stored.id(), stored.version(), status, reason);
                return;
            } catch (OptimisticLockingFailureException e) {
                log.debug("会话状态更新冲突，重试：sessionId={}", sessionId);
            }
        }
        log.warn("会话状态更新失败：sessionId={}, status={}", sessionId, status);
    }
}
