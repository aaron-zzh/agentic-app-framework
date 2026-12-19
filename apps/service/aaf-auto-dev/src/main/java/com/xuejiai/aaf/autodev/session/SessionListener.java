package com.xuejiai.aaf.autodev.session;

import java.util.Optional;
import java.util.concurrent.CompletableFuture;

import org.springframework.context.ApplicationEventPublisher;

import com.xuejiai.aaf.autodev.acp.client.AcpListener;
import com.xuejiai.aaf.autodev.acp.client.AcpPermissionOutcome;
import com.xuejiai.aaf.autodev.acp.client.AcpPermissionRequest;
import com.xuejiai.aaf.autodev.acp.client.AcpUpdate;
import com.xuejiai.aaf.autodev.model.DevPermission;
import com.xuejiai.aaf.autodev.model.DevSession;
import com.xuejiai.aaf.autodev.model.PermissionDecision;
import com.xuejiai.aaf.autodev.repository.DevEventRepository;
import com.xuejiai.aaf.autodev.repository.DevPermissionRepository;
import com.xuejiai.aaf.autodev.repository.DevSessionRepository;

import lombok.extern.slf4j.Slf4j;

/**
 * 一个会话的 ACP 监听器：把更新交给 {@link EventRecorder} 落库，把授权请求交给 {@link PermissionPolicy} 判定。
 *
 * <p>读线程上的回调只把工作排进串行队列，不做阻塞操作。会话 ID 要等 {@code session/new} 返回才有，{@link #bind} 之前到达的内容先排队，绑定后按顺序处理。
 */
@Slf4j
final class SessionListener implements AcpListener {

    private static final String RULE = "RULE";
    private static final String SYSTEM = "SYSTEM";

    private final long taskId;
    private final TaskContext context;
    private final DevEventRepository events;
    private final DevSessionRepository sessions;
    private final DevPermissionRepository permissions;
    private final PermissionBroker broker;
    private final SessionCallbacks callbacks;
    private final ApplicationEventPublisher publisher;
    private final SerialExecutor queue = new SerialExecutor();

    private volatile long sessionId;
    private volatile EventRecorder recorder;

    SessionListener(
            long taskId,
            TaskContext context,
            DevEventRepository events,
            DevSessionRepository sessions,
            DevPermissionRepository permissions,
            PermissionBroker broker,
            SessionCallbacks callbacks,
            ApplicationEventPublisher publisher) {
        this.taskId = taskId;
        this.context = context;
        this.events = events;
        this.sessions = sessions;
        this.permissions = permissions;
        this.broker = broker;
        this.callbacks = callbacks;
        this.publisher = publisher;
    }

    /** 绑定库里的会话记录，之后开始处理排队的内容。 */
    void bind(DevSession session) {
        this.sessionId = session.id();
        this.recorder =
                new EventRecorder(
                        taskId,
                        session.id(),
                        session.modeId(),
                        session.modelId(),
                        events,
                        sessions,
                        publisher);
        queue.open();
    }

    @Override
    public void onUpdate(String acpSessionId, boolean replay, AcpUpdate update) {
        // 恢复会话时重放的历史已经落过库，不再重复写
        if (replay) {
            return;
        }
        queue.execute(() -> recorder.onUpdate(update));
    }

    @Override
    public CompletableFuture<AcpPermissionOutcome> onPermission(AcpPermissionRequest request) {
        var outcome = new CompletableFuture<AcpPermissionOutcome>();
        queue.execute(() -> handlePermission(request, outcome));
        return outcome;
    }

    @Override
    public void onClosed() {
        queue.execute(
                () -> {
                    recorder.flushText();
                    cancelPending();
                    callbacks.onClosed(taskId, sessionId);
                });
    }

    void recordUserMessage(String text) {
        queue.execute(() -> recorder.recordUserMessage(text));
    }

    /** 一轮结束：记录事件并通知任务层。排在该轮全部更新之后，所以事件顺序正确。 */
    void finishTurn(String stopReason) {
        queue.execute(
                () -> {
                    recorder.recordTurnEnd(stopReason);
                    callbacks.onTurnEnd(taskId, sessionId, stopReason);
                });
    }

    /** 人作出决定后调用：记录事件，没有待处理请求时通知任务层继续。 */
    void permissionDecided(
            long permissionId,
            AcpPermissionRequest request,
            PermissionDecision decision,
            String decidedBy) {
        queue.execute(
                () -> {
                    recorder.recordPermission(permissionId, request, decision, decidedBy, null);
                    if (broker.count(sessionId) == 0) {
                        callbacks.onResumed(taskId, sessionId);
                    }
                });
    }

    /** 取消所有待处理的授权请求：回应 agent 取消，库里记为系统拒绝，避免留下永远待处理的记录。 */
    void cancelPending() {
        for (var item : broker.takeAll(sessionId)) {
            permissions.decide(item.permissionId(), PermissionDecision.DENIED, SYSTEM, null);
            item.outcome().complete(new AcpPermissionOutcome.Cancelled());
            recorder.recordPermission(
                    item.permissionId(),
                    item.request(),
                    PermissionDecision.DENIED,
                    SYSTEM,
                    "会话已取消或结束");
        }
    }

    /** 此前排队的内容全部处理完后完成，用于结束会话前确认事件已落库。 */
    CompletableFuture<Void> idle() {
        return queue.idle();
    }

    private void handlePermission(
            AcpPermissionRequest request, CompletableFuture<AcpPermissionOutcome> outcome) {
        var stored =
                permissions.insertIfAbsent(
                        sessionId,
                        request.askId(),
                        request.toolCallId(),
                        request.kind(),
                        request.raw().toString());
        // 恢复会话后重放的请求：沿用已作出的决定，不重复登记
        if (stored.decision() != PermissionDecision.PENDING) {
            outcome.complete(previousOutcome(stored, request));
            return;
        }
        var verdict = PermissionPolicy.evaluate(context, request);
        switch (verdict.action()) {
            case ALLOW ->
                    decideByRule(
                            stored,
                            request,
                            verdict,
                            request.allowOnce(),
                            PermissionDecision.ALLOWED,
                            outcome);
            case DENY ->
                    decideByRule(
                            stored,
                            request,
                            verdict,
                            request.rejectOnce(),
                            PermissionDecision.DENIED,
                            outcome);
            case ASK -> ask(stored, request, verdict, outcome);
        }
    }

    private void decideByRule(
            DevPermission stored,
            AcpPermissionRequest request,
            PermissionPolicy.Verdict verdict,
            Optional<AcpPermissionRequest.Option> option,
            PermissionDecision decision,
            CompletableFuture<AcpPermissionOutcome> outcome) {
        if (option.isEmpty()) {
            // agent 没有给出对应的一次性选项：不自行构造，也不放行，按取消回应
            permissions.decide(stored.id(), PermissionDecision.DENIED, RULE, null);
            recorder.recordPermission(
                    stored.id(),
                    request,
                    PermissionDecision.DENIED,
                    RULE,
                    "请求没有提供一次性选项：" + verdict.reason());
            outcome.complete(new AcpPermissionOutcome.Cancelled());
            return;
        }
        var optionId = option.get().optionId();
        permissions.decide(stored.id(), decision, RULE, optionId);
        recorder.recordPermission(stored.id(), request, decision, RULE, verdict.reason());
        outcome.complete(new AcpPermissionOutcome.Selected(optionId));
    }

    private void ask(
            DevPermission stored,
            AcpPermissionRequest request,
            PermissionPolicy.Verdict verdict,
            CompletableFuture<AcpPermissionOutcome> outcome) {
        broker.register(
                new PermissionBroker.Pending(stored.id(), sessionId, this, request, outcome));
        recorder.recordPermission(
                stored.id(), request, PermissionDecision.PENDING, null, verdict.reason());
        if (broker.count(sessionId) == 1) {
            callbacks.onWaitingInput(taskId, sessionId);
        }
    }

    private static AcpPermissionOutcome previousOutcome(
            DevPermission stored, AcpPermissionRequest request) {
        var optionId = stored.optionId();
        var valid =
                optionId != null
                        && request.options().stream()
                                .anyMatch(option -> optionId.equals(option.optionId()));
        return valid
                ? new AcpPermissionOutcome.Selected(optionId)
                : new AcpPermissionOutcome.Cancelled();
    }
}
