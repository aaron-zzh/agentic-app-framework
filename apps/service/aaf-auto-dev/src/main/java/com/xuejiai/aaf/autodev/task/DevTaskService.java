package com.xuejiai.aaf.autodev.task;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.autodev.model.DevEvent;
import com.xuejiai.aaf.autodev.model.DevProject;
import com.xuejiai.aaf.autodev.model.DevTask;
import com.xuejiai.aaf.autodev.model.EventKind;
import com.xuejiai.aaf.autodev.model.TaskKind;
import com.xuejiai.aaf.autodev.model.TaskOrigin;
import com.xuejiai.aaf.autodev.model.TaskStatus;
import com.xuejiai.aaf.autodev.repository.DevEventRepository;
import com.xuejiai.aaf.autodev.repository.DevProjectRepository;
import com.xuejiai.aaf.autodev.repository.DevTaskDependencyRepository;
import com.xuejiai.aaf.autodev.repository.DevTaskRepository;
import com.xuejiai.aaf.autodev.scope.WriteScope;
import com.xuejiai.aaf.autodev.session.TaskEventPublished;
import com.xuejiai.aaf.autodev.workspace.WorkspaceInfo;
import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.json.JsonMapper;

/**
 * 开发任务的数据与状态：创建、编辑草稿、依赖校验、状态流转。每次状态变化都写一条 {@link EventKind#STATUS} 事件并发布，供推送层感知。
 *
 * <p>只管数据，不启动会话；执行由 {@link DevTaskRunner} 负责，调度由 {@link DevTaskScheduler} 负责。
 */
@Service
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevTaskService {

    private static final int MAX_TITLE_LENGTH = 200;
    private static final int MAX_RETRY = 3;
    private static final JsonMapper MAPPER = JsonMapper.shared();

    /**
     * 任务的可编辑内容。
     *
     * @param kind 缺省为 {@link TaskKind#OTHER}
     * @param writeScope 写入范围；规划任务忽略，其他类型必须非空
     * @param dependsOn 依赖的任务 ID，必须在同一项目内
     */
    public record Draft(
            String title,
            String description,
            String acceptance,
            TaskKind kind,
            List<String> writeScope,
            List<String> refs,
            List<Long> dependsOn) {}

    private final DevTaskRepository tasks;
    private final DevTaskDependencyRepository dependencies;
    private final DevProjectRepository projects;
    private final DevEventRepository events;
    private final ApplicationEventPublisher publisher;

    public DevTask get(long id) {
        return tasks.findById(id).orElseThrow(() -> new BusinessException(404, "任务不存在：" + id));
    }

    public List<DevTask> list(long projectId) {
        return tasks.findByProject(projectId);
    }

    public List<Long> dependencyIds(long taskId) {
        return dependencies.findDependencyIds(taskId);
    }

    /** 项目内每个任务依赖的任务 ID，没有依赖的任务不在其中。 */
    public Map<Long, List<Long>> dependencyMap(long projectId) {
        var result = new HashMap<Long, List<Long>>();
        for (var edge : dependencies.findByProject(projectId)) {
            result.computeIfAbsent(edge.taskId(), key -> new ArrayList<>()).add(edge.dependsOnId());
        }
        return result;
    }

    /** 事件按序号读取，序号大于 {@code afterSeq} 的最多 {@code limit} 条。 */
    public List<DevEvent> events(long taskId, long afterSeq, int limit) {
        return events.findAfter(taskId, afterSeq, limit);
    }

    /** 创建草稿任务；项目开启自动开始时直接进入就绪。 */
    public DevTask create(long projectId, Draft draft, TaskOrigin origin, String originRef) {
        var project = loadProject(projectId);
        var kind = kindOf(draft);
        var scope = validatedScope(kind, draft.writeScope());
        validateTitle(draft.title());
        var dependsOn = validatedDependencies(projectId, null, draft.dependsOn());
        var created =
                tasks.insert(
                        newTask(
                                projectId,
                                draft,
                                kind,
                                scope,
                                origin == null ? TaskOrigin.MANUAL : origin,
                                originRef));
        dependsOn.forEach(dependsOnId -> dependencies.add(created.id(), dependsOnId));
        recordStatus(created, TaskStatus.DRAFT, null);
        return project.autoStart() ? ready(created.id()) : created;
    }

    /** 创建一个规划任务并置为就绪，需求文本放在说明里。 */
    public DevTask createPlan(long projectId, String title, String requirement) {
        var draft =
                new Draft(title, requirement, "", TaskKind.PLAN, List.of(), List.of(), List.of());
        var created = create(projectId, draft, TaskOrigin.MANUAL, null);
        return created.status() == TaskStatus.READY ? created : ready(created.id());
    }

    /** 编辑草稿。只有草稿可编辑，依赖整体替换。 */
    public DevTask update(long id, Draft draft) {
        var current = get(id);
        if (current.status() != TaskStatus.DRAFT) {
            throw new BusinessException(409, "只有草稿任务可以编辑");
        }
        var kind = kindOf(draft);
        var scope = validatedScope(kind, draft.writeScope());
        validateTitle(draft.title());
        var dependsOn = validatedDependencies(current.projectId(), current.id(), draft.dependsOn());
        var edited =
                new DevTask(
                        current.id(),
                        current.projectId(),
                        current.seq(),
                        draft.title().trim(),
                        draft.description(),
                        draft.acceptance(),
                        kind,
                        scope,
                        current.status(),
                        current.statusReason(),
                        current.originType(),
                        current.originRef(),
                        orEmpty(draft.refs()),
                        current.baseCommit(),
                        current.branch(),
                        current.worktreePath(),
                        current.resultSummary(),
                        current.createdAt(),
                        current.updatedAt(),
                        current.version());
        var saved = withConflictRetry(id, fresh -> tasks.updateContent(withVersion(edited, fresh)));
        dependencyIds(id).forEach(existing -> dependencies.remove(id, existing));
        dependsOn.forEach(dependsOnId -> dependencies.add(id, dependsOnId));
        return saved;
    }

    /** 草稿确认为就绪，可以被调度。 */
    public DevTask ready(long id) {
        return transition(id, Set.of(TaskStatus.DRAFT), TaskStatus.READY, null);
    }

    /**
     * 状态流转。当前状态不在 {@code from} 里时抛 409。与并发更新冲突时重读重试。
     *
     * @param reason 失败、中断、取消的原因，其他状态可为空
     */
    public DevTask transition(long id, Set<TaskStatus> from, TaskStatus to, String reason) {
        return tryTransition(id, from, to, reason)
                .orElseThrow(
                        () ->
                                new BusinessException(
                                        409, "任务当前状态不允许此操作：" + get(id).status() + " → " + to));
    }

    /** 同 {@link #transition}，但状态不符时返回空而不是抛异常，用于后台线程里的“尽力而为”流转。 */
    public Optional<DevTask> tryTransition(
            long id, Set<TaskStatus> from, TaskStatus to, String reason) {
        for (var attempt = 0; attempt < MAX_RETRY; attempt++) {
            var current = get(id);
            if (!from.contains(current.status())) {
                return Optional.empty();
            }
            try {
                var updated = tasks.updateStatus(id, current.version(), to, reason);
                recordStatus(updated, to, reason);
                return Optional.of(updated);
            } catch (OptimisticLockingFailureException e) {
                // 其他线程刚改过，重读后再判断一次
            }
        }
        return Optional.empty();
    }

    /** 记录任务的工作区。 */
    public DevTask recordWorkspace(long id, WorkspaceInfo workspace) {
        return withConflictRetry(
                id,
                fresh ->
                        tasks.updateWorkspace(
                                id,
                                fresh.version(),
                                workspace.baseCommit(),
                                workspace.branch(),
                                workspace.path()));
    }

    public DevTask recordResult(long id, String summary) {
        return withConflictRetry(
                id, fresh -> tasks.updateResultSummary(id, fresh.version(), summary));
    }

    /** 记录验证、合并等没有会话的事件。 */
    public void recordEvent(long taskId, EventKind kind, Map<String, Object> payload) {
        var event = events.append(taskId, null, kind, null, MAPPER.valueToTree(payload).toString());
        publisher.publishEvent(new TaskEventPublished(taskId, event.seq(), kind));
    }

    private void recordStatus(DevTask task, TaskStatus status, String reason) {
        var payload = new HashMap<String, Object>();
        payload.put("status", status.name());
        payload.put("reason", reason);
        recordEvent(task.id(), EventKind.STATUS, payload);
    }

    private DevProject loadProject(long projectId) {
        return projects.findById(projectId)
                .orElseThrow(() -> new BusinessException(404, "项目不存在：" + projectId));
    }

    private static TaskKind kindOf(Draft draft) {
        return draft.kind() == null ? TaskKind.OTHER : draft.kind();
    }

    private static void validateTitle(String title) {
        if (title == null || title.isBlank() || title.length() > MAX_TITLE_LENGTH) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "任务标题不能为空，且不超过 200 字");
        }
    }

    /** 规划任务只读，范围固定为空；其他类型必须声明范围，且每个模式都合法。 */
    private static List<String> validatedScope(TaskKind kind, List<String> scope) {
        if (kind == TaskKind.PLAN) {
            return List.of();
        }
        var patterns = orEmpty(scope);
        if (patterns.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "非规划任务必须声明写入范围");
        }
        for (var pattern : patterns) {
            WriteScope.invalidReason(pattern)
                    .ifPresent(
                            reason -> {
                                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, reason);
                            });
        }
        return patterns.stream().map(String::trim).toList();
    }

    /**
     * 校验依赖：任务存在、与本任务同属一个项目、不依赖自己，且加入后不成环。
     *
     * @param taskId 被编辑的任务；新建时为空
     */
    private List<Long> validatedDependencies(long projectId, Long taskId, List<Long> dependsOn) {
        var ids = orEmpty(dependsOn).stream().distinct().toList();
        if (ids.isEmpty()) {
            return ids;
        }
        var known = new HashSet<Long>();
        tasks.findByProject(projectId).forEach(task -> known.add(task.id()));
        for (var id : ids) {
            if (!known.contains(id)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "依赖的任务不在本项目内：" + id);
            }
            if (id.equals(taskId)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "任务不能依赖自己");
            }
        }
        if (taskId != null && createsCycle(projectId, taskId, ids)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "依赖关系成环");
        }
        return ids;
    }

    /** 给 {@code taskId} 加上这些依赖后，是否存在从某个依赖回到 {@code taskId} 的路径。 */
    private boolean createsCycle(long projectId, long taskId, List<Long> newDependencies) {
        var edges = new HashMap<Long, List<Long>>();
        for (var edge : dependencies.findByProject(projectId)) {
            // 被编辑任务的旧依赖会被整体替换，不计入
            if (edge.taskId() != taskId) {
                edges.computeIfAbsent(edge.taskId(), key -> new ArrayList<>())
                        .add(edge.dependsOnId());
            }
        }
        var visited = new HashSet<Long>();
        var pending = new ArrayList<>(newDependencies);
        while (!pending.isEmpty()) {
            var current = pending.removeLast();
            if (current == taskId) {
                return true;
            }
            if (visited.add(current)) {
                pending.addAll(edges.getOrDefault(current, List.of()));
            }
        }
        return false;
    }

    private DevTask withConflictRetry(long id, Function<DevTask, DevTask> operation) {
        for (var attempt = 1; ; attempt++) {
            try {
                return operation.apply(get(id));
            } catch (OptimisticLockingFailureException e) {
                if (attempt >= MAX_RETRY) {
                    throw new BusinessException(409, "任务正在被修改，请重试");
                }
            }
        }
    }

    private static DevTask newTask(
            long projectId,
            Draft draft,
            TaskKind kind,
            List<String> scope,
            TaskOrigin origin,
            String originRef) {
        return new DevTask(
                null,
                projectId,
                0,
                draft.title().trim(),
                draft.description(),
                draft.acceptance(),
                kind,
                scope,
                TaskStatus.DRAFT,
                null,
                origin,
                originRef,
                orEmpty(draft.refs()),
                null,
                null,
                null,
                null,
                null,
                null,
                0);
    }

    private static DevTask withVersion(DevTask task, DevTask fresh) {
        return new DevTask(
                task.id(),
                task.projectId(),
                task.seq(),
                task.title(),
                task.description(),
                task.acceptance(),
                task.kind(),
                task.writeScope(),
                task.status(),
                task.statusReason(),
                task.originType(),
                task.originRef(),
                task.refs(),
                task.baseCommit(),
                task.branch(),
                task.worktreePath(),
                task.resultSummary(),
                task.createdAt(),
                task.updatedAt(),
                fresh.version());
    }

    private static <T> List<T> orEmpty(List<T> values) {
        return values == null ? List.of() : values;
    }
}
