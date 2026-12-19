package com.xuejiai.aaf.module.sdoc.job;

/** 任务状态，与表约束 {@code ck_sdoc_job_status} 一致。 */
public final class SdocJobStatus {

    public static final String PENDING = "PENDING";
    public static final String RUNNING = "RUNNING";
    public static final String SUCCEEDED = "SUCCEEDED";
    public static final String FAILED = "FAILED";
    public static final String CANCELLED = "CANCELLED";

    private SdocJobStatus() {}
}
