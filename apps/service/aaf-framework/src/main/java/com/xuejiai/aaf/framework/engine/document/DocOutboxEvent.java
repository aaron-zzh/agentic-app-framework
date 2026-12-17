package com.xuejiai.aaf.framework.engine.document;

/**
 * 已领取的异步投影事件（{@code sdoc_outbox}）。
 *
 * @param id 事件 id
 * @param docId 文档内部 id
 * @param versionId 触发投影的版本
 * @param eventType UPSERT / DELETE / REBUILD
 * @param attempts 含本次在内的尝试次数
 */
public record DocOutboxEvent(Long id, Long docId, Long versionId, String eventType, int attempts) {}
