package com.xuejiai.aaf.autodev.task;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;
import java.util.stream.Collectors;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.autodev.model.DevProject;
import com.xuejiai.aaf.autodev.model.DevTask;
import com.xuejiai.aaf.autodev.model.DevTaskDependency;
import com.xuejiai.aaf.autodev.model.TaskStatus;
import com.xuejiai.aaf.autodev.repository.DevProjectRepository;
import com.xuejiai.aaf.autodev.repository.DevSessionRepository;
import com.xuejiai.aaf.autodev.repository.DevTaskDependencyRepository;
import com.xuejiai.aaf.autodev.repository.DevTaskRepository;
import com.xuejiai.aaf.autodev.scope.ScopeConflict;
import com.xuejiai.aaf.autodev.workspace.DevWorkspaceService;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 任务调度循环：从就绪任务里挑出可以运行的，交给 {@link DevTaskRunner}。
 *
 * <p>只做判定，不阻塞：任务的执行放进虚拟线程。判定规则按项目逐个应用：依赖全部已合并，与占用名额的任务写入范围不冲突，运行中的任务数不超过并发上限。 非 git
 * 项目没有工作区隔离，并发上限固定为 1。
 *
 * <p>单实例运行，不需要分布式锁；用一把本地锁避免定时扫描与事件唤醒同时进行。
 */
@Slf4j
@Component
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevTaskScheduler {

    /** 占用并发名额的状态。 */
    private static final Set<TaskStatus> OCCUPYING =
            EnumSet.of(TaskStatus.RUNNING, TaskStatus.WAITING_INPUT, TaskStatus.VERIFYING);

    private static final long SCAN_INTERVAL_MILLIS = 5000;

    private final DevProjectRepository projects;
    private final DevTaskRepository tasks;
    private final DevTaskDependencyRepository dependencies;
    private final DevSessionRepository sessions;
    private final DevTaskService taskService;
    private final DevTaskRunner runner;
    private final DevWorkspaceService workspaces;
    private final ReentrantLock lock = new ReentrantLock();

    /** 服务启动时，上次遗留的运行中任务和会话的进程已随服务退出，标记为已中断，由人决定是否重试。 */
    @EventListener(ApplicationReadyEvent.class)
    public void recoverInterrupted() {
        var interruptedTasks = tasks.interruptInFlight("服务重启，会话已丢失");
        var interruptedSessions = sessions.interruptActive();
        if (interruptedTasks > 0 || interruptedSessions > 0) {
            log.info("启动时标记中断：任务 {} 个，会话 {} 个", interruptedTasks, interruptedSessions);
        }
    }

    @Scheduled(initialDelay = SCAN_INTERVAL_MILLIS, fixedDelay = SCAN_INTERVAL_MILLIS)
    public void scan() {
        if (!lock.tryLock()) {
            return;
        }
        try {
            for (var project : projects.findAll()) {
                scheduleProject(project);
            }
        } catch (RuntimeException e) {
            log.error("任务调度出错", e);
        } finally {
            lock.unlock();
        }
    }

    /** 任务结束后名额可能释放，立即再扫描一次，不必等下一个周期。 */
    @EventListener
    public void onSlotReleased(TaskSlotReleased event) {
        Thread.ofVirtual().start(this::scan);
    }

    private void scheduleProject(DevProject project) {
        var ready = tasks.findByProjectAndStatuses(project.id(), Set.of(TaskStatus.READY));
        if (ready.isEmpty()) {
            return;
        }
        var occupying = new ArrayList<>(tasks.findByProjectAndStatuses(project.id(), OCCUPYING));
        var limit = concurrencyLimit(project);
        if (occupying.size() >= limit) {
            return;
        }
        var merged = mergedIds(project.id());
        var prerequisites = prerequisites(project.id());
        for (var task : ready) {
            if (occupying.size() >= limit) {
                return;
            }
            if (!merged.containsAll(prerequisites.getOrDefault(task.id(), List.of()))
                    || conflictsWithAny(task, occupying, project)) {
                continue;
            }
            if (taskService
                    .tryTransition(task.id(), Set.of(TaskStatus.READY), TaskStatus.RUNNING, null)
                    .isPresent()) {
                occupying.add(task);
                start(task);
            }
        }
    }

    private void start(DevTask task) {
        Thread.ofVirtual().name("autodev-task-" + task.id()).start(() -> runner.run(task.id()));
    }

    /** git 项目按配置的并发上限；非 git 项目没有隔离，固定为 1。 */
    private int concurrencyLimit(DevProject project) {
        return workspaces.isGitRepository(project.rootPath()) ? project.maxConcurrency() : 1;
    }

    private Set<Long> mergedIds(long projectId) {
        return tasks.findByProjectAndStatuses(projectId, Set.of(TaskStatus.MERGED)).stream()
                .map(DevTask::id)
                .collect(Collectors.toSet());
    }

    /** 任务 ID 到它依赖的任务 ID 列表。 */
    private Map<Long, List<Long>> prerequisites(long projectId) {
        var result = new HashMap<Long, List<Long>>();
        for (DevTaskDependency edge : dependencies.findByProject(projectId)) {
            result.computeIfAbsent(edge.taskId(), key -> new ArrayList<>()).add(edge.dependsOnId());
        }
        return result;
    }

    private static boolean conflictsWithAny(
            DevTask task, List<DevTask> others, DevProject project) {
        var checked = new HashSet<Long>();
        for (var other : others) {
            if (checked.add(other.id())
                    && ScopeConflict.conflicts(
                            task.writeScope(), other.writeScope(), project.exclusiveFiles())) {
                return true;
            }
        }
        return false;
    }
}
