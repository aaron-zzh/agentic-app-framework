package com.xuejiai.aaf.autodev.task;

import java.util.List;
import java.util.function.Supplier;

import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.autodev.model.DevTask;
import com.xuejiai.aaf.autodev.model.TaskKind;
import com.xuejiai.aaf.autodev.model.TaskOrigin;
import com.xuejiai.aaf.autodev.model.TaskStatus;
import com.xuejiai.aaf.autodev.project.DevProjectService;
import com.xuejiai.aaf.common.exception.BusinessException;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.json.JsonMapper;

/**
 * 助理可调用的开发任务工具：查询项目与任务，创建草稿，启动任务。
 *
 * <p>只有管理员可用。每次调用都读取当前登录身份，读不到或不是管理员就拒绝，宁可不可用也不放行。返回给模型的是简短的 JSON 或中文说明，出错时返回原因而不是抛异常，模型能据此重试或告知用户。
 */
@Component
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevTaskTools {

    static final String PROJECT_LIST = "dev_project_list";
    static final String TASK_LIST = "dev_task_list";
    static final String TASK_STATUS = "dev_task_status";
    static final String TASK_CREATE = "dev_task_create";
    static final String TASK_START = "dev_task_start";

    private static final JsonMapper MAPPER = JsonMapper.shared();
    private static final List<String> ADMIN_ROLES = List.of("ROLE_ADMIN", "ROLE_SUPER_ADMIN");

    private final DevProjectService projects;
    private final DevTaskService tasks;

    private record ProjectBrief(Long id, String name, String rootPath) {}

    private record TaskBrief(
            Long id,
            int seq,
            String title,
            TaskKind kind,
            TaskStatus status,
            String statusReason,
            String resultSummary,
            List<Long> dependsOn) {}

    @Tool(name = PROJECT_LIST, description = "列出开发项目（本机上的代码目录）；只读。")
    public String listProjects() {
        return guarded(
                () ->
                        projects.list().stream()
                                .map(
                                        project ->
                                                new ProjectBrief(
                                                        project.id(),
                                                        project.name(),
                                                        project.rootPath()))
                                .toList());
    }

    @Tool(name = TASK_LIST, description = "列出某个项目的开发任务，可按状态过滤；只读。")
    public String listTasks(
            @ToolParam(description = "项目 ID") long projectId,
            @ToolParam(
                            description =
                                    "状态：DRAFT、READY、RUNNING、WAITING_INPUT、VERIFYING、IN_REVIEW、MERGED、FAILED、INTERRUPTED、CANCELLED；不填则不过滤",
                            required = false)
                    String status) {
        return guarded(
                () -> {
                    var wanted = parseStatus(status);
                    var dependencies = tasks.dependencyMap(projectId);
                    return tasks.list(projectId).stream()
                            .filter(task -> wanted == null || task.status() == wanted)
                            .map(
                                    task ->
                                            brief(
                                                    task,
                                                    dependencies.getOrDefault(
                                                            task.id(), List.of())))
                            .toList();
                });
    }

    @Tool(name = TASK_STATUS, description = "查询单个开发任务的状态、失败原因和结果摘要；只读。")
    public String taskStatus(@ToolParam(description = "任务 ID") long taskId) {
        return guarded(() -> brief(tasks.get(taskId), tasks.dependencyIds(taskId)));
    }

    @Tool(
            name = TASK_CREATE,
            description = "创建一个开发任务草稿，不会自动开始。一个任务只做一件事，写入范围要尽量小。创建后需要再调用启动工具或由用户在界面确认。")
    public String createTask(
            @ToolParam(description = "项目 ID") long projectId,
            @ToolParam(description = "任务标题") String title,
            @ToolParam(description = "任务说明", required = false) String description,
            @ToolParam(description = "完成标准，让执行者和审核人都能判断是否做完", required = false) String acceptance,
            @ToolParam(
                            description = "类型：CONTRACT、BACKEND、FRONTEND、DOC、OTHER，缺省 OTHER",
                            required = false)
                    String kind,
            @ToolParam(description = "允许修改的路径，相对于项目根目录，可用通配符，如 apps/service/x/**")
                    List<String> writeScope,
            @ToolParam(description = "依赖的任务 ID，这些任务合并后本任务才会启动", required = false)
                    List<Long> dependsOn) {
        return guarded(
                () -> {
                    var draft =
                            new DevTaskService.Draft(
                                    title,
                                    description,
                                    acceptance,
                                    parseKind(kind),
                                    writeScope,
                                    List.of(),
                                    dependsOn);
                    var task = tasks.create(projectId, draft, TaskOrigin.ASSISTANT, null);
                    return brief(task, tasks.dependencyIds(task.id()));
                });
    }

    @Tool(name = TASK_START, description = "确认草稿任务并交给调度器启动，任务会在本机调用 kiro-cli 修改代码。属于高风险操作，需要用户确认。")
    public String startTask(@ToolParam(description = "任务 ID") long taskId) {
        return guarded(() -> brief(tasks.ready(taskId), tasks.dependencyIds(taskId)));
    }

    /** 管理员才能执行；业务错误以文字返回给模型。 */
    private String guarded(Supplier<Object> action) {
        if (!isAdmin()) {
            return "无权限：开发任务只有管理员可以使用";
        }
        try {
            return MAPPER.writeValueAsString(action.get());
        } catch (BusinessException e) {
            return "失败：" + e.getMessage();
        } catch (IllegalArgumentException e) {
            return "失败：" + e.getMessage();
        }
    }

    private static boolean isAdmin() {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null
                && authentication.isAuthenticated()
                && authentication.getAuthorities().stream()
                        .anyMatch(authority -> ADMIN_ROLES.contains(authority.getAuthority()));
    }

    private static TaskBrief brief(DevTask task, List<Long> dependsOn) {
        return new TaskBrief(
                task.id(),
                task.seq(),
                task.title(),
                task.kind(),
                task.status(),
                task.statusReason(),
                task.resultSummary(),
                dependsOn);
    }

    private static TaskStatus parseStatus(String status) {
        if (status == null || status.isBlank()) {
            return null;
        }
        return TaskStatus.valueOf(status.strip().toUpperCase());
    }

    /** 助理只能创建可执行的任务草稿，规划任务走专门的入口。 */
    private static TaskKind parseKind(String kind) {
        if (kind == null || kind.isBlank()) {
            return TaskKind.OTHER;
        }
        var parsed = TaskKind.valueOf(kind.strip().toUpperCase());
        if (parsed == TaskKind.PLAN) {
            throw new IllegalArgumentException("不能通过本工具创建规划任务");
        }
        return parsed;
    }
}
