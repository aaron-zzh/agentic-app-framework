package com.xuejiai.aaf.autodev.task;

import java.util.List;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.xuejiai.aaf.autodev.model.DevTask;
import com.xuejiai.aaf.autodev.model.TaskOrigin;
import com.xuejiai.aaf.autodev.session.DevSessionService;
import com.xuejiai.aaf.autodev.task.vo.EventVO;
import com.xuejiai.aaf.autodev.task.vo.PermissionDecisionDTO;
import com.xuejiai.aaf.autodev.task.vo.PlanDTO;
import com.xuejiai.aaf.autodev.task.vo.RejectDTO;
import com.xuejiai.aaf.autodev.task.vo.TaskSaveDTO;
import com.xuejiai.aaf.autodev.task.vo.TaskVO;
import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.model.Result;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/**
 * 开发任务接口，仅管理员可用，{@code aaf.autodev.enabled} 关闭时不注册。
 *
 * <p>接口不限制来源地址，手机等远程客户端用管理员账号登录后即可调用。SSE 连接无法带自定义请求头的客户端（如浏览器原生 {@code EventSource}），需要改用基于 fetch
 * 的实现。
 */
@Tag(name = "开发任务")
@RestController
@RequestMapping("/api/autodev")
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
@RequiredArgsConstructor
public class DevTaskController {

    private static final int DEFAULT_EVENT_LIMIT = 200;
    private static final int MAX_EVENT_LIMIT = 500;

    private final DevTaskService taskService;
    private final DevTaskRunner taskRunner;
    private final DevSessionService sessionService;
    private final DevEventStream eventStream;

    @Operation(summary = "提交需求，创建规划任务")
    @PostMapping("/projects/{projectId}/plan")
    public Result<TaskVO> plan(@PathVariable long projectId, @Valid @RequestBody PlanDTO dto) {
        return Result.success(
                view(taskService.createPlan(projectId, dto.title(), dto.requirement())));
    }

    @Operation(summary = "项目的任务列表")
    @GetMapping("/projects/{projectId}/tasks")
    public Result<List<TaskVO>> list(@PathVariable long projectId) {
        var dependencies = taskService.dependencyMap(projectId);
        return Result.success(
                taskService.list(projectId).stream()
                        .map(
                                task ->
                                        TaskVO.from(
                                                task,
                                                dependencies.getOrDefault(task.id(), List.of())))
                        .toList());
    }

    @Operation(summary = "手动创建草稿任务")
    @PostMapping("/projects/{projectId}/tasks")
    public Result<TaskVO> create(
            @PathVariable long projectId, @Valid @RequestBody TaskSaveDTO dto) {
        return Result.success(
                view(taskService.create(projectId, dto.toDraft(), TaskOrigin.MANUAL, null)));
    }

    @Operation(summary = "任务详情")
    @GetMapping("/tasks/{id}")
    public Result<TaskVO> get(@PathVariable long id) {
        return Result.success(view(taskService.get(id)));
    }

    @Operation(summary = "编辑草稿任务")
    @PutMapping("/tasks/{id}")
    public Result<TaskVO> update(@PathVariable long id, @Valid @RequestBody TaskSaveDTO dto) {
        return Result.success(view(taskService.update(id, dto.toDraft())));
    }

    @Operation(summary = "确认草稿，进入就绪等待调度")
    @PostMapping("/tasks/{id}/start")
    public Result<TaskVO> start(@PathVariable long id) {
        return Result.success(view(taskService.ready(id)));
    }

    @Operation(summary = "取消任务")
    @PostMapping("/tasks/{id}/cancel")
    public Result<TaskVO> cancel(@PathVariable long id) {
        return Result.success(view(taskRunner.cancel(id)));
    }

    @Operation(summary = "重试失败或中断的任务")
    @PostMapping("/tasks/{id}/retry")
    public Result<TaskVO> retry(@PathVariable long id) {
        return Result.success(view(taskRunner.retry(id)));
    }

    @Operation(summary = "审核通过并合并")
    @PostMapping("/tasks/{id}/approve")
    public Result<TaskVO> approve(@PathVariable long id) {
        return Result.success(view(taskRunner.approve(id)));
    }

    @Operation(summary = "退回任务")
    @PostMapping("/tasks/{id}/reject")
    public Result<TaskVO> reject(
            @PathVariable long id, @Valid @RequestBody(required = false) RejectDTO dto) {
        return Result.success(view(taskRunner.reject(id, dto == null ? null : dto.reason())));
    }

    @Operation(summary = "任务分支相对基线的改动")
    @GetMapping("/tasks/{id}/diff")
    public Result<String> diff(@PathVariable long id) {
        return Result.success(taskRunner.diff(id));
    }

    @Operation(summary = "任务事件分页")
    @GetMapping("/tasks/{id}/events")
    public Result<List<EventVO>> events(
            @PathVariable long id,
            @RequestParam(defaultValue = "0") long afterSeq,
            @RequestParam(defaultValue = "" + DEFAULT_EVENT_LIMIT) int limit) {
        taskService.get(id);
        var size = Math.max(1, Math.min(limit, MAX_EVENT_LIMIT));
        return Result.success(
                taskService.events(id, afterSeq, size).stream().map(EventVO::from).toList());
    }

    @Operation(summary = "订阅任务事件（SSE）")
    @GetMapping("/tasks/{id}/stream")
    public SseEmitter taskStream(
            @PathVariable long id,
            @RequestParam(defaultValue = "0") long afterSeq,
            @RequestHeader(value = "Last-Event-ID", required = false) String lastEventId) {
        return eventStream.subscribeTask(id, resumeFrom(lastEventId, afterSeq));
    }

    @Operation(summary = "订阅项目内的任务变化（SSE）")
    @GetMapping("/projects/{projectId}/stream")
    public SseEmitter projectStream(@PathVariable long projectId) {
        return eventStream.subscribeProject(projectId);
    }

    @Operation(summary = "回应待处理的授权请求")
    @PostMapping("/permissions/{id}/decision")
    public Result<Void> decide(
            @PathVariable long id,
            @Valid @RequestBody PermissionDecisionDTO dto,
            Authentication authentication) {
        sessionService.decidePermission(id, dto.optionId(), authentication.getName());
        return Result.success();
    }

    private TaskVO view(DevTask task) {
        return TaskVO.from(task, taskService.dependencyIds(task.id()));
    }

    /** 断线重连时浏览器会带 Last-Event-ID，优先于查询参数。 */
    private static long resumeFrom(String lastEventId, long afterSeq) {
        if (lastEventId == null || lastEventId.isBlank()) {
            return afterSeq;
        }
        try {
            return Long.parseLong(lastEventId.strip());
        } catch (NumberFormatException e) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "Last-Event-ID 不合法");
        }
    }
}
