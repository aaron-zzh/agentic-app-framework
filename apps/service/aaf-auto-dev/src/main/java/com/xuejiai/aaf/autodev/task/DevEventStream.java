package com.xuejiai.aaf.autodev.task;

import java.io.IOException;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.event.EventListener;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.xuejiai.aaf.autodev.model.DevEvent;
import com.xuejiai.aaf.autodev.model.EventKind;
import com.xuejiai.aaf.autodev.repository.DevPermissionRepository;
import com.xuejiai.aaf.autodev.session.TaskEventPublished;
import com.xuejiai.aaf.autodev.task.vo.EventVO;
import com.xuejiai.aaf.common.exception.BusinessException;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import tools.jackson.databind.json.JsonMapper;

/**
 * 任务事件的 SSE 推送。
 *
 * <p>任务流：连接时先从 {@code afterSeq} 之后补发，再随新事件推送。每个连接记着自己已发到的序号，收到通知后从库里读后续事件，所以补发和实时不会重复也不会乱序，断线重连用
 * {@code Last-Event-ID} 续传。工具调用行更新时序号不变，由另写的状态事件通知，客户端据此重读。
 *
 * <p>项目流：任务状态变化和授权请求时推送一条轻量通知，附带待处理授权数量，客户端据此让查询失效，不在客户端保存服务端数据。
 *
 * <p>事件发布线程是会话的事件线程，不能阻塞，所以推送都放进虚拟线程，同一连接的多次通知合并成一次读取。
 */
@Slf4j
@Component
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevEventStream {

    private static final Duration TIMEOUT = Duration.ofMinutes(30);
    private static final int PAGE_SIZE = 200;
    private static final JsonMapper MAPPER = JsonMapper.shared();

    private final DevTaskService taskService;
    private final DevPermissionRepository permissions;
    private final Map<Long, Set<TaskSubscriber>> taskSubscribers = new ConcurrentHashMap<>();
    private final Map<Long, Set<ProjectSubscriber>> projectSubscribers = new ConcurrentHashMap<>();

    /** 订阅任务事件，从序号大于 {@code afterSeq} 的开始。任务不存在时抛 404。 */
    public SseEmitter subscribeTask(long taskId, long afterSeq) {
        taskService.get(taskId);
        var emitter = new SseEmitter(TIMEOUT.toMillis());
        var subscriber = new TaskSubscriber(taskId, emitter, afterSeq);
        var set = taskSubscribers.computeIfAbsent(taskId, key -> ConcurrentHashMap.newKeySet());
        set.add(subscriber);
        emitter.onCompletion(() -> set.remove(subscriber));
        emitter.onTimeout(emitter::complete);
        emitter.onError(error -> set.remove(subscriber));
        subscriber.signal();
        return emitter;
    }

    /** 订阅项目内的任务变化。连接后先推一条当前待处理授权数量。 */
    public SseEmitter subscribeProject(long projectId) {
        var emitter = new SseEmitter(TIMEOUT.toMillis());
        var subscriber = new ProjectSubscriber(emitter);
        var set =
                projectSubscribers.computeIfAbsent(projectId, key -> ConcurrentHashMap.newKeySet());
        set.add(subscriber);
        emitter.onCompletion(() -> set.remove(subscriber));
        emitter.onTimeout(emitter::complete);
        emitter.onError(error -> set.remove(subscriber));
        Thread.ofVirtual()
                .start(
                        () ->
                                subscriber.send(
                                        "snapshot",
                                        Map.of("pendingPermissions", pending(projectId))));
        return emitter;
    }

    @EventListener
    public void onEvent(TaskEventPublished event) {
        var subscribers = taskSubscribers.get(event.taskId());
        if (subscribers != null) {
            subscribers.forEach(TaskSubscriber::signal);
        }
        if (!projectSubscribers.isEmpty()
                && (event.kind() == EventKind.STATUS || event.kind() == EventKind.PERMISSION)) {
            Thread.ofVirtual().start(() -> notifyProjects(event));
        }
    }

    private void notifyProjects(TaskEventPublished event) {
        try {
            var projectId = taskService.get(event.taskId()).projectId();
            var subscribers = projectSubscribers.get(projectId);
            if (subscribers == null || subscribers.isEmpty()) {
                return;
            }
            var payload = new HashMap<String, Object>();
            payload.put("taskId", event.taskId());
            payload.put("seq", event.seq());
            payload.put("kind", event.kind().name());
            payload.put("pendingPermissions", pending(projectId));
            subscribers.forEach(subscriber -> subscriber.send("task", payload));
        } catch (BusinessException e) {
            // 任务已被删除，没有可通知的对象
            log.debug("任务已不存在，跳过项目通知：taskId={}", event.taskId());
        }
    }

    private int pending(long projectId) {
        return permissions.countPendingByProject(projectId);
    }

    /** 一个任务流连接。 */
    private final class TaskSubscriber {

        private final long taskId;
        private final SseEmitter emitter;
        private final AtomicBoolean dirty = new AtomicBoolean();
        private final AtomicBoolean running = new AtomicBoolean();
        private volatile boolean closed;
        private long lastSeq;

        TaskSubscriber(long taskId, SseEmitter emitter, long afterSeq) {
            this.taskId = taskId;
            this.emitter = emitter;
            this.lastSeq = afterSeq;
        }

        /** 有新事件或刚连接。多次通知合并，同一时刻只有一个线程在读取和发送。 */
        void signal() {
            dirty.set(true);
            if (!closed && running.compareAndSet(false, true)) {
                Thread.ofVirtual().start(this::loop);
            }
        }

        private void loop() {
            try {
                while (!closed && dirty.getAndSet(false)) {
                    drain();
                }
            } finally {
                running.set(false);
                if (!closed && dirty.get() && running.compareAndSet(false, true)) {
                    Thread.ofVirtual().start(this::loop);
                }
            }
        }

        private void drain() {
            while (!closed) {
                var page = taskService.events(taskId, lastSeq, PAGE_SIZE);
                for (var event : page) {
                    if (!send(event)) {
                        return;
                    }
                    lastSeq = event.seq();
                }
                if (page.size() < PAGE_SIZE) {
                    return;
                }
            }
        }

        private boolean send(DevEvent event) {
            try {
                emitter.send(
                        SseEmitter.event()
                                .id(String.valueOf(event.seq()))
                                .name(event.kind().name())
                                .data(
                                        MAPPER.writeValueAsString(EventVO.from(event)),
                                        MediaType.APPLICATION_JSON));
                return true;
            } catch (IOException | IllegalStateException e) {
                // 客户端已断开，连接作废，不再读取
                closed = true;
                emitter.completeWithError(e);
                return false;
            }
        }
    }

    /** 一个项目流连接。 */
    private static final class ProjectSubscriber {

        private final SseEmitter emitter;

        ProjectSubscriber(SseEmitter emitter) {
            this.emitter = emitter;
        }

        void send(String name, Object payload) {
            try {
                emitter.send(
                        SseEmitter.event()
                                .name(name)
                                .data(
                                        MAPPER.writeValueAsString(payload),
                                        MediaType.APPLICATION_JSON));
            } catch (IOException | IllegalStateException e) {
                emitter.completeWithError(e);
            }
        }
    }
}
