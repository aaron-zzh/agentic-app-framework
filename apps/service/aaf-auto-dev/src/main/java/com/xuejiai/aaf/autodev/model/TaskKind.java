package com.xuejiai.aaf.autodev.model;

/** 开发任务类型。 */
public enum TaskKind {
    /** 规划：只读代码，提交任务列表，没有写入范围。 */
    PLAN,
    /** 契约：接口定义、共享类型、数据结构，先于前后端任务合并。 */
    CONTRACT,
    BACKEND,
    FRONTEND,
    DOC,
    OTHER
}
