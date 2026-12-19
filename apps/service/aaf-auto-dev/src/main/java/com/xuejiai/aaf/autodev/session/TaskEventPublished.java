package com.xuejiai.aaf.autodev.session;

import com.xuejiai.aaf.autodev.model.EventKind;

/**
 * 任务事件已落库。供推送层订阅，按 {@code seq} 读取内容。
 *
 * @param seq 事件序号；工具调用行更新时序号不变，另有一条状态事件通知续传方
 */
public record TaskEventPublished(long taskId, long seq, EventKind kind) {}
