package com.xuejiai.aaf.module.sdoc.job;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.framework.security.PermissionExecutionService;
import com.xuejiai.aaf.framework.task.queue.TaskHandler;

import lombok.extern.slf4j.Slf4j;

/**
 * 队列任务 {@code SDOC_JOB} 的处理器：领取任务（PENDING → RUNNING）→ 以所有者身份、在其组织与工作区上下文中按种类调用 {@link
 * SdocJobRunner} → 写成功或失败。
 *
 * <p>失败不交给队列重试（入队时重试次数为 0），而是记为 FAILED，由用户在任务列表中重试；业务异常的 message 原样作为失败说明，其他异常只给通用说明并记日志。 执行中被取消时保持
 * CANCELLED。已结束或已被领取的任务直接跳过（队列重复投递时幂等）。
 *
 * <p>成功后若输入带 {@code next}，以同一所有者身份交给 {@link SdocJobSuccessor} 提交下一种任务（AAF-144
 * #14406）；提交被拒时由串联记入本任务报告 {@code chainStopped}（#14419），其余异常只记日志。重试失败的任务时输入原样保留（含 {@code
 * next}），重试成功后照常继续串联。
 */
@Slf4j
@Component
public class SdocJobTaskHandler implements TaskHandler {

    /** 单个任务的超时：导入大 PDF、数字人视频都可能较慢。 */
    private static final long TIMEOUT_SECONDS = 30 * 60;

    private final SdocJobService jobService;
    private final PermissionExecutionService permissionExecutionService;
    private final Map<String, SdocJobRunner> runners;
    private final List<SdocJobSuccessor> successors;

    public SdocJobTaskHandler(
            SdocJobService jobService,
            PermissionExecutionService permissionExecutionService,
            List<SdocJobRunner> runners,
            List<SdocJobSuccessor> successors) {
        this.jobService = jobService;
        this.permissionExecutionService = permissionExecutionService;
        this.successors = successors;
        this.runners =
                runners.stream()
                        .collect(
                                Collectors.toUnmodifiableMap(
                                        SdocJobRunner::kind, Function.identity()));
    }

    @Override
    public String taskType() {
        return SdocJobService.TASK_TYPE;
    }

    @Override
    public long timeoutSeconds() {
        return TIMEOUT_SECONDS;
    }

    @Override
    public String handle(String taskId, String payload) {
        UUID uid;
        try {
            uid = UUID.fromString(payload.trim());
        } catch (IllegalArgumentException invalid) {
            log.warn("任务载荷不是 uid，丢弃 taskId={}", taskId);
            return "invalid";
        }
        var found = jobService.load(uid);
        if (found.isEmpty() || !SdocJobService.taskId(found.get()).equals(taskId)) {
            // 已删除，或是旧的执行次数（用户已重试）
            return "stale";
        }
        var job = found.get();
        if (!jobService.start(job)) {
            return "skipped";
        }
        var runner = runners.get(job.kind());
        if (runner == null) {
            jobService.fail(job, "NO_RUNNER", "暂不支持这种任务");
            return "failed";
        }
        try {
            var outcome =
                    permissionExecutionService.runAsOwner(
                            job.ownerId(),
                            "sdoc-job-" + job.kind().toLowerCase(),
                            () ->
                                    inOrgContext(
                                            job,
                                            () -> runner.run(new SdocJobContext(job, jobService))));
            jobService.succeed(job, outcome);
            submitNext(job, outcome);
            return "succeeded";
        } catch (SdocJobCancelledException cancelled) {
            return "cancelled";
        } catch (BusinessException business) {
            jobService.fail(job, String.valueOf(business.getCode()), business.getMessage());
            return "failed";
        } catch (RuntimeException failure) {
            log.error("任务执行失败 uid={} kind={}", job.uid(), job.kind(), failure);
            jobService.fail(job, "INTERNAL", "处理失败，请稍后重试");
            return "failed";
        }
    }

    /** 串联下一种任务：在所有者身份与其组织、工作区上下文中提交；失败不影响本任务。 */
    private void submitNext(SdocJobRow job, SdocJobOutcome outcome) {
        if (!(job.input() != null && job.input().get("next") instanceof List<?> next)
                || next.isEmpty()) {
            return;
        }
        try {
            permissionExecutionService.runAsOwner(
                    job.ownerId(),
                    "sdoc-job-next",
                    () ->
                            inOrgContext(
                                    job,
                                    () -> {
                                        successors.forEach(
                                                successor -> successor.submitNext(job, outcome));
                                        return null;
                                    }));
        } catch (RuntimeException failure) {
            log.warn(
                    "串联下一任务失败 uid={} kind={}: {}",
                    job.uid(),
                    job.kind(),
                    failure.getMessage(),
                    failure);
        }
    }

    private static <T> T inOrgContext(SdocJobRow job, java.util.function.Supplier<T> action) {
        var previousOrgId = OrgContext.getCurrentOrgId();
        var previousWorkspaceId = OrgContext.getCurrentWorkspaceId();
        OrgContext.setCurrentOrgId(job.orgId());
        OrgContext.setCurrentWorkspaceId(job.workspaceId());
        try {
            return action.get();
        } finally {
            OrgContext.setCurrentOrgId(previousOrgId);
            OrgContext.setCurrentWorkspaceId(previousWorkspaceId);
        }
    }
}
