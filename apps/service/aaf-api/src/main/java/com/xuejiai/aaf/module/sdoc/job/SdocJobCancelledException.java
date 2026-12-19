package com.xuejiai.aaf.module.sdoc.job;

/** 执行中发现任务已被用户取消：结束执行，任务保持 CANCELLED，不算失败。 */
public class SdocJobCancelledException extends RuntimeException {

    public SdocJobCancelledException() {
        super("任务已取消", null, false, false);
    }
}
