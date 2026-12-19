package com.xuejiai.aaf.autodev.task;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.autodev.model.DevProject;
import com.xuejiai.aaf.autodev.model.DevTask;
import com.xuejiai.aaf.autodev.model.EventKind;
import com.xuejiai.aaf.autodev.model.SessionStatus;
import com.xuejiai.aaf.autodev.model.TaskKind;
import com.xuejiai.aaf.autodev.model.TaskStatus;
import com.xuejiai.aaf.autodev.repository.DevProjectRepository;
import com.xuejiai.aaf.autodev.scope.WriteScope;
import com.xuejiai.aaf.autodev.session.DevSessionService;
import com.xuejiai.aaf.autodev.session.SessionCallbacks;
import com.xuejiai.aaf.autodev.session.SessionHandle;
import com.xuejiai.aaf.autodev.verify.DevVerifyService;
import com.xuejiai.aaf.autodev.workspace.DevWorkspaceService;
import com.xuejiai.aaf.autodev.workspace.GitCommandException;
import com.xuejiai.aaf.autodev.workspace.WorkspaceInfo;
import com.xuejiai.aaf.common.exception.BusinessException;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 执行一个任务的完整过程，以及审核、取消、重试这些人触发的操作。
 *
 * <p>{@link #run} 会阻塞到任务离开运行阶段（冷启动约 20 秒，会话和验证各可能持续数分钟），必须在虚拟线程里调用，调度器就是这么做的。 一轮是否结束以 {@code
 * session/prompt} 的响应为准，在 {@code run} 里同步等待，所以不在会话的事件线程上做提交和验证。
 *
 * <p>非 git 项目没有隔离：直接在项目目录里运行，没有分支和 diff，所以不校验写入范围，批准后不做合并。
 */
@Slf4j
@Service
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevTaskRunner implements SessionCallbacks {

    private static final Set<TaskStatus> RUNNING_STATES =
            EnumSet.of(TaskStatus.RUNNING, TaskStatus.WAITING_INPUT, TaskStatus.VERIFYING);

    private static final Set<TaskStatus> CANCELLABLE =
            EnumSet.of(
                    TaskStatus.DRAFT,
                    TaskStatus.READY,
                    TaskStatus.RUNNING,
                    TaskStatus.WAITING_INPUT,
                    TaskStatus.VERIFYING,
                    TaskStatus.IN_REVIEW,
                    TaskStatus.FAILED,
                    TaskStatus.INTERRUPTED);

    private static final String END_TURN = "end_turn";
    private static final int MAX_LISTED_FILES = 10;

    private final DevTaskService taskService;
    private final DevProjectRepository projects;
    private final DevWorkspaceService workspaces;
    private final DevSessionService sessions;
    private final TaskToolBridge toolBridge;
    private final DevVerifyService verifier;
    private final ApplicationEventPublisher publisher;

    private final ConcurrentHashMap<Long, SessionHandle> active = new ConcurrentHashMap<>();

    /** 执行任务直到它离开运行阶段。出现意外异常时把任务置为失败，不向调用方抛出。 */
    public void run(long taskId) {
        try {
            var task = taskService.get(taskId);
            var project = loadProject(task);
            execute(project, task);
        } catch (RuntimeException e) {
            log.error("任务执行出错：taskId={}", taskId, e);
            fail(taskId, "执行出错：" + e.getMessage());
        } finally {
            toolBridge.revoke(taskId);
            active.remove(taskId);
            publisher.publishEvent(new TaskSlotReleased(taskId));
        }
    }

    /** 批准：把任务分支合并到集成分支，成功即已合并；冲突则任务失败并保留工作目录。非隔离的任务没有可合并的内容，直接记为已合并。 */
    public DevTask approve(long taskId) {
        var task = requireStatus(taskId, TaskStatus.IN_REVIEW);
        if (task.branch() == null) {
            return merged(task, "未隔离，没有分支需要合并");
        }
        var project = loadProject(task);
        try {
            var result = workspaces.merge(project, task.branch());
            var payload = new HashMap<String, Object>();
            payload.put("merged", result.merged());
            payload.put("commit", result.commit());
            payload.put("conflictFiles", result.conflictFiles());
            taskService.recordEvent(taskId, EventKind.MERGE, payload);
            if (result.merged()) {
                var updated = merged(task, null);
                cleanup(project, task);
                return updated;
            }
            return taskService.transition(
                    taskId,
                    Set.of(TaskStatus.IN_REVIEW),
                    TaskStatus.FAILED,
                    "合并冲突：" + summarize(result.conflictFiles()));
        } catch (GitCommandException e) {
            taskService.tryTransition(
                    taskId,
                    Set.of(TaskStatus.IN_REVIEW),
                    TaskStatus.FAILED,
                    "合并失败：" + e.getMessage());
            throw new BusinessException(500, "合并失败：" + e.getMessage());
        }
    }

    /** 退回：不合并，任务置为失败，可以重试。 */
    public DevTask reject(long taskId, String reason) {
        var text = reason == null || reason.isBlank() ? "已退回" : "已退回：" + reason.strip();
        return taskService.transition(
                taskId, Set.of(TaskStatus.IN_REVIEW), TaskStatus.FAILED, text);
    }

    /** 任务分支相对基线的改动。非隔离的任务没有分支，工作区已清理的任务无法再比较。 */
    public String diff(long taskId) {
        var task = taskService.get(taskId);
        if (task.branch() == null || task.worktreePath() == null || task.baseCommit() == null) {
            throw new BusinessException(409, "任务没有独立工作区，没有可比较的改动");
        }
        try {
            return workspaces.diff(task.worktreePath(), task.baseCommit());
        } catch (GitCommandException e) {
            throw new BusinessException(409, "工作区已清理或不可用：" + e.getMessage());
        }
    }

    /** 取消。运行中的任务会终止会话，工作区由执行线程在退出时清理；其他状态直接清理。 */
    public DevTask cancel(long taskId) {
        var before = taskService.get(taskId).status();
        var cancelled = taskService.transition(taskId, CANCELLABLE, TaskStatus.CANCELLED, "已取消");
        var handle = active.get(taskId);
        if (handle != null) {
            sessions.cancel(handle);
        }
        // 运行阶段的任务由执行线程在退出时清理，此处清理会删掉它正在用的工作区
        if (!RUNNING_STATES.contains(before)) {
            cleanup(loadProject(cancelled), cancelled);
        }
        publisher.publishEvent(new TaskSlotReleased(taskId));
        return cancelled;
    }

    /** 重试：失败或中断的任务重新就绪，由调度器重新启动。会重建工作区，不恢复原会话，也不自动重发上一次的指令。 */
    public DevTask retry(long taskId) {
        return taskService.transition(
                taskId, Set.of(TaskStatus.FAILED, TaskStatus.INTERRUPTED), TaskStatus.READY, null);
    }

    @Override
    public void onWaitingInput(long taskId, long sessionId) {
        taskService.tryTransition(
                taskId, Set.of(TaskStatus.RUNNING), TaskStatus.WAITING_INPUT, "等待授权");
    }

    @Override
    public void onResumed(long taskId, long sessionId) {
        taskService.tryTransition(
                taskId, Set.of(TaskStatus.WAITING_INPUT), TaskStatus.RUNNING, null);
    }

    @Override
    public void onTurnEnd(long taskId, long sessionId, String stopReason) {
        // 一轮的结果由 run 在等待 prompt 响应时处理，这里不重复
    }

    @Override
    public void onClosed(long taskId, long sessionId) {
        // 进程意外退出时，等待中的 prompt 会异常完成，由 run 处理
    }

    private void execute(DevProject project, DevTask task) {
        var workspace = prepareWorkspace(project, task);
        task = taskService.recordWorkspace(task.id(), workspace);
        var handle =
                sessions.start(project, task, workspace, List.of(toolBridge.serverFor(task)), this);
        active.put(task.id(), handle);
        String stopReason = null;
        Throwable failure = null;
        try {
            stopReason = sessions.prompt(handle, promptFor(task)).join();
        } catch (CompletionException e) {
            failure = e.getCause() == null ? e : e.getCause();
        }
        sessions.end(
                handle,
                failure == null ? SessionStatus.ENDED : SessionStatus.FAILED,
                failure == null ? stopReason : "error");
        if (isCancelled(task.id())) {
            cleanup(project, task);
        } else if (failure != null) {
            fail(task.id(), "会话出错：" + failure.getMessage());
        } else if (!END_TURN.equals(stopReason)) {
            fail(task.id(), "会话以 " + stopReason + " 结束");
        } else {
            afterTurn(project, taskService.get(task.id()), workspace);
        }
    }

    /** 规划任务只读，直接用项目目录；其他任务建独立工作区。重试时先清理上一次的残留。 */
    private WorkspaceInfo prepareWorkspace(DevProject project, DevTask task) {
        if (task.kind() == TaskKind.PLAN) {
            return new WorkspaceInfo(project.rootPath(), null, null, false);
        }
        if (task.branch() != null) {
            workspaces.remove(project, task);
        }
        return workspaces.prepare(project, task.seq());
    }

    private void afterTurn(DevProject project, DevTask task, WorkspaceInfo workspace) {
        if (task.kind() == TaskKind.PLAN) {
            taskService.tryTransition(task.id(), RUNNING_STATES, TaskStatus.MERGED, "规划完成，任务草稿已提交");
            return;
        }
        if (workspace.isolated() && !withinScope(task, workspace)) {
            return;
        }
        if (taskService
                .tryTransition(task.id(), RUNNING_STATES, TaskStatus.VERIFYING, null)
                .isEmpty()) {
            return;
        }
        var result = verifier.run(Path.of(workspace.path()), project.verifyCommands());
        taskService.recordEvent(task.id(), EventKind.VERIFY, verifyPayload(result));
        if (!result.passed()) {
            fail(task.id(), "验证未通过：" + result.failedCommand());
            return;
        }
        var note = workspace.isolated() ? null : "未隔离：直接在项目目录里运行，没有分支和 diff 可审核";
        taskService.tryTransition(
                task.id(), Set.of(TaskStatus.VERIFYING), TaskStatus.IN_REVIEW, note);
        if (isCancelled(task.id())) {
            cleanup(project, task);
        }
    }

    /** 提交工作区里的全部改动，并校验没有越出写入范围。越界即失败，返回 false。 */
    private boolean withinScope(DevTask task, WorkspaceInfo workspace) {
        workspaces.commitAll(workspace.path(), "task #%d: %s".formatted(task.seq(), task.title()));
        var changed = workspaces.changedFiles(workspace.path(), task.baseCommit());
        var outside = WriteScope.outside(task.writeScope(), changed);
        if (outside.isEmpty()) {
            return true;
        }
        fail(task.id(), "改动超出写入范围：" + summarize(outside));
        return false;
    }

    private DevTask merged(DevTask task, String note) {
        var updated =
                taskService.transition(
                        task.id(), Set.of(TaskStatus.IN_REVIEW), TaskStatus.MERGED, note);
        publisher.publishEvent(new TaskSlotReleased(task.id()));
        return updated;
    }

    private void fail(long taskId, String reason) {
        taskService.tryTransition(taskId, RUNNING_STATES, TaskStatus.FAILED, reason);
    }

    private boolean isCancelled(long taskId) {
        return taskService.get(taskId).status() == TaskStatus.CANCELLED;
    }

    private DevTask requireStatus(long taskId, TaskStatus expected) {
        var task = taskService.get(taskId);
        if (task.status() != expected) {
            throw new BusinessException(409, "任务当前状态不允许此操作：" + task.status());
        }
        return task;
    }

    private DevProject loadProject(DevTask task) {
        return projects.findById(task.projectId())
                .orElseThrow(() -> new BusinessException(404, "项目不存在：" + task.projectId()));
    }

    /** 清理工作区，失败只记日志，不影响任务状态。 */
    private void cleanup(DevProject project, DevTask task) {
        try {
            workspaces.remove(project, taskService.get(task.id()));
        } catch (RuntimeException e) {
            log.warn("清理工作区失败：taskId={}", task.id(), e);
        }
    }

    private static String promptFor(DevTask task) {
        return task.kind() == TaskKind.PLAN ? TaskPrompts.plan(task) : TaskPrompts.execute(task);
    }

    private static String summarize(List<String> files) {
        var shown = files.stream().limit(MAX_LISTED_FILES).toList();
        var more = files.size() > shown.size() ? " 等 " + files.size() + " 个文件" : "";
        return String.join("、", shown) + more;
    }

    private static Map<String, Object> verifyPayload(DevVerifyService.Result result) {
        var steps = new ArrayList<Map<String, Object>>();
        for (var step : result.steps()) {
            var item = new HashMap<String, Object>();
            item.put("command", step.command());
            item.put("exitCode", step.exitCode());
            item.put("timedOut", step.timedOut());
            item.put("durationMillis", step.durationMillis());
            item.put("output", step.output());
            steps.add(item);
        }
        var payload = new HashMap<String, Object>();
        payload.put("passed", result.passed());
        payload.put("steps", steps);
        return payload;
    }
}
