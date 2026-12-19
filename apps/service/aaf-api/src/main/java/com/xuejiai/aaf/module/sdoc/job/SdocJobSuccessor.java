package com.xuejiai.aaf.module.sdoc.job;

/**
 * 任务成功后的串联（AAF-144 #14406）：任务输入带 {@code next} 时提交下一种任务。
 *
 * <p>由 {@link SdocJobTaskHandler}
 * 在任务记为成功之后、以任务所有者身份与其组织、工作区上下文调用；实现方（演示讲稿、配音、数字人）负责校验与提交。提交失败不影响已成功的任务，只记日志。
 */
public interface SdocJobSuccessor {

    /**
     * 提交下一种任务；输入没有 {@code next} 时什么都不做。
     *
     * @param job 刚成功的任务
     * @param outcome 其执行结果（导入的新文档 uid 在 {@code result.docUid}）
     */
    void submitNext(SdocJobRow job, SdocJobOutcome outcome);
}
