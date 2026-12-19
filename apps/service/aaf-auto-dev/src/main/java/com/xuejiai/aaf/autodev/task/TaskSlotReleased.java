package com.xuejiai.aaf.autodev.task;

/** 任务结束或状态变化，占用的并发名额可能已释放，调度器据此立即再扫描一次。 */
public record TaskSlotReleased(long taskId) {}
