package com.xuejiai.aaf.module.sdoc.job;

/**
 * 任务执行器：一种任务一个实现，Spring Bean 自动登记，{@link SdocJobTaskHandler} 按 {@link #kind()} 路由（同支付成功按订单类型分派）。
 *
 * <p>在任务所有者身份与其组织、工作区上下文中运行（事务外）；须幂等：同一任务重跑得到同一结果，已写过版本的不再写（见 {@link
 * SdocJobContext#result()}）。失败抛运行时异常，业务异常的 message 原样展示给用户。
 */
public interface SdocJobRunner {

    /** 任务种类，见 {@link SdocJobKind}。 */
    String kind();

    /** 执行任务；步骤之间调用 {@link SdocJobContext#progress} 汇报进度（同时检查是否已取消）。 */
    SdocJobOutcome run(SdocJobContext context);
}
