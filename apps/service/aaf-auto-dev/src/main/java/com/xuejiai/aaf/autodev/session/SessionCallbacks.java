package com.xuejiai.aaf.autodev.session;

/**
 * 会话向任务层汇报的事件。会话层只管会话和事件，任务状态由实现方（调度器）根据这些回调变更。
 *
 * <p>回调在会话自己的串行线程上调用，同一会话的回调按发生顺序到达。
 */
public interface SessionCallbacks {

    /** 出现需要人处理的授权请求，任务应进入等待输入。 */
    void onWaitingInput(long taskId, long sessionId);

    /** 待处理的授权请求都已处理，任务可回到运行中。 */
    void onResumed(long taskId, long sessionId);

    /** 一轮指令结束。{@code stopReason} 如 {@code end_turn}、{@code cancelled}；轮次出错时为 {@code error}。 */
    void onTurnEnd(long taskId, long sessionId, String stopReason);

    /** 进程退出或连接关闭，会话不可再用。 */
    void onClosed(long taskId, long sessionId);
}
