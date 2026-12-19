package com.xuejiai.aaf.module.sdoc.job;

import java.util.Map;

/**
 * 执行器拿到的任务上下文：任务本身、汇报进度（节流后写库并推送事件）与取消检查。
 *
 * <p>进度汇报同时检查任务是否已被用户取消，已取消时抛 {@link SdocJobCancelledException} 结束执行。
 */
public final class SdocJobContext {

    /** 两次进度事件的最短间隔。 */
    private static final long PROGRESS_INTERVAL_NANOS = 1_500_000_000L;

    private final SdocJobRow job;
    private final SdocJobService jobService;
    private long lastReportNanos;
    private int lastProgress = -1;

    SdocJobContext(SdocJobRow job, SdocJobService jobService) {
        this.job = job;
        this.jobService = jobService;
    }

    public SdocJobRow job() {
        return job;
    }

    public Map<String, Object> input() {
        return job.input() == null ? Map.of() : job.input();
    }

    /** 上次执行留下的结果（如已写入的版本号）；首次执行为空。 */
    public Map<String, Object> result() {
        return job.result() == null ? Map.of() : job.result();
    }

    /**
     * 汇报进度：done / total 换算为百分比；节流，至少间隔 1.5 秒或完成时才写库与推送。
     *
     * @param step 当前步骤说明，如「读取 第 3/20 页」
     * @throws SdocJobCancelledException 任务已被取消
     */
    public void progress(int done, int total, String step) {
        checkCancelled();
        var percent = total <= 0 ? 0 : (int) Math.min(99, (long) done * 100 / total);
        var now = System.nanoTime();
        if (percent == lastProgress && done < total) {
            return;
        }
        if (now - lastReportNanos < PROGRESS_INTERVAL_NANOS && done < total) {
            return;
        }
        lastReportNanos = now;
        lastProgress = percent;
        jobService.reportProgress(job, percent, step);
    }

    /** 保存中间结果（如已写入的版本号），之后失败重试时据此跳过已完成的步骤。 */
    public void saveResult(Long targetDocId, Map<String, Object> result) {
        jobService.saveResult(job, targetDocId, result);
    }

    /**
     * @throws SdocJobCancelledException 任务已被取消
     */
    public void checkCancelled() {
        if (jobService.isCancelled(job)) {
            throw new SdocJobCancelledException();
        }
    }
}
