package com.xuejiai.aaf.module.sdoc.job;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.UuidV7;
import com.xuejiai.aaf.framework.messaging.event.SysEventPublisher;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.framework.task.queue.AsyncTaskMessage;
import com.xuejiai.aaf.framework.task.queue.TaskQueue;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 智能文档异步任务（AAF-143 design.md「通用任务」）：提交、重试、取消、查询，以及执行过程中的状态迁移与事件。
 *
 * <p>任务只属于提交人：查询、重试、取消都只认所有者，他人的任务按不存在处理。提交时按所有者 + 幂等键去重，同一次提交重复调用返回同一任务。入队的队列任务 ID 为 {@code
 * sdoc-job:{uid}:{attempt}}，用户重试时 attempt 加一，得到新的队列任务。
 *
 * <p>事件 {@code sdoc.job.{progress|succeeded|failed|cancelled}} 发给所有者，载荷为任务 uid、种类、状态、进度、步骤与目标文档
 * uid；只作变化通知，前端收到后重新查询。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SdocJobService {

    static final String TASK_TYPE = "SDOC_JOB";
    private static final String TASK_ID_PREFIX = "sdoc-job:";
    private static final String EVENT_PREFIX = "sdoc.job.";
    private static final Set<String> KINDS =
            Set.of(
                    SdocJobKind.IMPORT,
                    SdocJobKind.OUTLINE,
                    SdocJobKind.TRANSCRIPT,
                    SdocJobKind.NARRATION,
                    SdocJobKind.AVATAR,
                    SdocJobKind.EXPORT,
                    SdocJobKind.INSIGHT);
    private static final int MAX_KEY_LENGTH = 100;
    private static final int DEFAULT_LIST_SIZE = 20;
    private static final int MAX_LIST_SIZE = 100;

    private final SdocJobStore store;
    private final TaskQueue taskQueue;
    private final SysEventPublisher eventPublisher;
    private final OperatorContext operatorContext;

    // ---------------------------------------------------------------- 对外

    /**
     * 提交任务并入队；同一所有者的幂等键已存在时返回已有任务，不重复入队。种类的输入由调用方（如导入服务）校验。
     *
     * @param targetDocId 作用的文档（追加目标）；新建时为空
     */
    public SdocJobRow submit(
            String kind, Long targetDocId, Map<String, Object> input, String idempotencyKey) {
        var ownerId = requireUser();
        if (!KINDS.contains(kind)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "未知的任务种类：" + kind);
        }
        var key = idempotencyKey == null ? "" : idempotencyKey.trim();
        if (key.isEmpty() || key.length() > MAX_KEY_LENGTH) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "幂等键不能为空，且不超过 100 个字符");
        }
        var uid = UuidV7.next();
        var job =
                store.insertIfAbsent(
                        uid,
                        kind,
                        targetDocId,
                        input,
                        key,
                        OrgContext.getCurrentOrgId(),
                        OrgContext.getCurrentWorkspaceId(),
                        ownerId);
        if (job.uid().equals(uid)) {
            enqueue(job);
        } else if (!job.kind().equals(kind)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "幂等键已用于另一种任务");
        }
        return job;
    }

    /** 重试失败或已取消的任务。 */
    public SdocJobRow retry(String uid) {
        var job = owned(uid);
        if (!store.resetForRetry(job.id())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "只能重试失败或已取消的任务");
        }
        var reset = reload(job);
        enqueue(reset);
        return reset;
    }

    /** 取消排队或执行中的任务；执行中的任务在下一次汇报进度时结束。 */
    public SdocJobRow cancel(String uid) {
        var job = owned(uid);
        if (!store.cancel(job.id())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "任务已结束，不能取消");
        }
        var cancelled = reload(job);
        publish(cancelled, "cancelled");
        return cancelled;
    }

    /** 本人的任务；不存在或不是本人的为空。 */
    public Optional<SdocJobRow> find(String uid) {
        var parsed = parseUid(uid);
        var ownerId = operatorContext.currentOwnerId().orElse(null);
        if (parsed == null || ownerId == null) {
            return Optional.empty();
        }
        return store.findByUid(parsed).filter(job -> job.ownerId() == ownerId);
    }

    /** 本人最近的任务，新的在前。 */
    public List<SdocJobRow> list(Collection<String> kinds, boolean active, Integer first) {
        var limit = Math.clamp(first == null ? DEFAULT_LIST_SIZE : first, 1, MAX_LIST_SIZE);
        return store.listByOwner(requireUser(), kinds, active, limit);
    }

    // ---------------------------------------------------------------- 执行过程（供
    // SdocJobTaskHandler、SdocJobContext）

    Optional<SdocJobRow> load(UUID uid) {
        return store.findByUid(uid);
    }

    boolean start(SdocJobRow job) {
        return store.markRunning(job.id());
    }

    void reportProgress(SdocJobRow job, int progress, String step) {
        store.updateProgress(job.id(), progress, step);
        var payload = basePayload(job, SdocJobStatus.RUNNING);
        payload.put("progress", progress);
        payload.put("step", step);
        send(job, "progress", payload);
    }

    void saveResult(SdocJobRow job, Long targetDocId, Map<String, Object> result) {
        store.saveResult(job.id(), targetDocId, result);
    }

    boolean isCancelled(SdocJobRow job) {
        return SdocJobStatus.CANCELLED.equals(store.status(job.id()));
    }

    void succeed(SdocJobRow job, SdocJobOutcome outcome) {
        if (store.markSucceeded(job.id(), outcome)) {
            publish(reload(job), "succeeded");
        }
    }

    void fail(SdocJobRow job, String code, String detail) {
        if (store.markFailed(job.id(), code, detail)) {
            publish(reload(job), "failed");
        }
    }

    static String taskId(SdocJobRow job) {
        return TASK_ID_PREFIX + job.uid() + ":" + job.attempt();
    }

    // ---------------------------------------------------------------- 内部

    private void enqueue(SdocJobRow job) {
        // 失败由用户在任务列表中重试，队列不自动重试（重试次数 0），避免重复扣费与重复写版本
        taskQueue.enqueue(
                new AsyncTaskMessage(
                        taskId(job),
                        TASK_TYPE,
                        job.uid().toString(),
                        5,
                        0,
                        0,
                        LocalDateTime.now(),
                        null));
    }

    private void publish(SdocJobRow job, String action) {
        var payload = basePayload(job, job.status());
        payload.put("progress", job.progress());
        if (job.failureDetail() != null) {
            payload.put("failure", job.failureDetail());
        }
        send(job, action, payload);
    }

    private Map<String, Object> basePayload(SdocJobRow job, String status) {
        var payload = new LinkedHashMap<String, Object>();
        payload.put("uid", job.uid().toString());
        payload.put("kind", job.kind());
        payload.put("status", status);
        if (job.targetDocUid() != null) {
            payload.put("docUid", job.targetDocUid().toString());
        }
        return payload;
    }

    /** 事件只作变化通知；发布失败不影响任务本身。 */
    private void send(SdocJobRow job, String action, Map<String, Object> payload) {
        try {
            eventPublisher.publish(job.ownerId(), EVENT_PREFIX + action, Map.of(), payload);
        } catch (RuntimeException failure) {
            log.warn("任务事件发布失败 uid={} action={}", job.uid(), action, failure);
        }
    }

    private SdocJobRow owned(String uid) {
        return find(uid)
                .orElseThrow(() -> new BusinessException(GlobalErrorCode.NOT_FOUND, "任务不存在"));
    }

    private SdocJobRow reload(SdocJobRow job) {
        return store.findByUid(job.uid()).orElseThrow();
    }

    private long requireUser() {
        return operatorContext
                .currentOwnerId()
                .orElseThrow(() -> new BusinessException(GlobalErrorCode.UNAUTHORIZED, "请先登录"));
    }

    private static UUID parseUid(String uid) {
        if (uid == null || uid.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(uid.trim());
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }
}
