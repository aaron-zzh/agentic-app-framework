package com.xuejiai.aaf.module.sdoc.job;

/** 任务种类，与表约束 {@code ck_sdoc_job_kind}、GraphQL 枚举 {@code SdocJobKind} 一致。 */
public final class SdocJobKind {

    /** 导入（AAF-143）。 */
    public static final String IMPORT = "IMPORT";

    /** 起草讲稿（AAF-144）。 */
    public static final String TRANSCRIPT = "TRANSCRIPT";

    /** 配音（AAF-144）。 */
    public static final String NARRATION = "NARRATION";

    /** 数字人口型视频（AAF-144）。 */
    public static final String AVATAR = "AVATAR";

    /** 导出讲解视频（AAF-144 #14407）。 */
    public static final String EXPORT = "EXPORT";

    private SdocJobKind() {}
}
