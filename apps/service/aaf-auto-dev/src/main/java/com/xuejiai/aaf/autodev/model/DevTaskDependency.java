package com.xuejiai.aaf.autodev.model;

/**
 * 任务依赖：任务 taskId 要等 dependsOnId 合并后才能启动。同一项目内，无环。
 *
 * @param taskId 被阻塞的任务
 * @param dependsOnId 被依赖的任务
 */
public record DevTaskDependency(Long taskId, Long dependsOnId) {}
