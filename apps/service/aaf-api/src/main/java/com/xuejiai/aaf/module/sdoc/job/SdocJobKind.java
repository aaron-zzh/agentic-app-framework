package com.xuejiai.aaf.module.sdoc.job;

/** 任务种类，与表约束 {@code ck_sdoc_job_kind}、GraphQL 枚举 {@code SdocJobKind} 一致。 */
public final class SdocJobKind {

    /** 导入（AAF-143）。 */
    public static final String IMPORT = "IMPORT";

    /** 课件大纲（AAF-144 #14415）。 */
    public static final String OUTLINE = "OUTLINE";

    /** 起草讲稿（AAF-144）。 */
    public static final String TRANSCRIPT = "TRANSCRIPT";

    /** 配音（AAF-144）。 */
    public static final String NARRATION = "NARRATION";

    /** 数字人口型视频（AAF-144）。 */
    public static final String AVATAR = "AVATAR";

    /** 导出讲解视频（AAF-144 #14407）。 */
    public static final String EXPORT = "EXPORT";

    /** AI 解读本页（AAF-145 #14506）：按需、逐页，结果为页 section 的解读注释子单元。 */
    public static final String INSIGHT = "INSIGHT";

    private SdocJobKind() {}
}
