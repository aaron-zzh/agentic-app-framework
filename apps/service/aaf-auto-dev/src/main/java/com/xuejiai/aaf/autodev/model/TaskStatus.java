package com.xuejiai.aaf.autodev.model;

/** 开发任务状态，含义与流转见功能设计。 */
public enum TaskStatus {
    /** 草稿：已创建，信息未确认。 */
    DRAFT,
    /** 就绪：可以被调度。 */
    READY,
    /** 运行中：kiro-cli 正在工作。 */
    RUNNING,
    /** 等待输入：有待处理的授权请求或需要人回答。 */
    WAITING_INPUT,
    /** 验证中：在工作目录运行项目的验证命令。 */
    VERIFYING,
    /** 待审核：验证已通过，等人查看改动。 */
    IN_REVIEW,
    /** 已合并：改动已并入集成分支。 */
    MERGED,
    /** 失败：运行出错、验证不过、范围越界或合并冲突。 */
    FAILED,
    /** 已中断：服务重启或进程退出导致会话丢失。 */
    INTERRUPTED,
    /** 已取消：人主动取消。 */
    CANCELLED
}
