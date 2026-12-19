package com.xuejiai.aaf.autodev.model;

/** 任务来源。 */
public enum TaskOrigin {
    MANUAL,
    /** 助理对话创建，来源引用记录助理线程。 */
    ASSISTANT,
    /** 生产客户反馈。仅预留，当前不实现。 */
    FEEDBACK
}
