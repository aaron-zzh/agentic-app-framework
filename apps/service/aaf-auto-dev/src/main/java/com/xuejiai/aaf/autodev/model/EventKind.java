package com.xuejiai.aaf.autodev.model;

/** 任务事件类型，只追加，按任务内序号排序。 */
public enum EventKind {
    USER_MESSAGE,
    AGENT_MESSAGE,
    AGENT_THOUGHT,
    /** 工具调用，按 toolCallId 更新同一行。 */
    TOOL_CALL,
    PERMISSION,
    TURN_END,
    VERIFY,
    MERGE,
    /** 任务状态变化。 */
    STATUS
}
