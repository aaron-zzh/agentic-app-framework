package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.time.LocalDateTime;
import java.util.UUID;

import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.task.queue.AsyncTaskMessage;
import com.xuejiai.aaf.framework.task.queue.TaskQueue;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * {@code KNOWLEDGE_ONTOLOGY_BACKFILL} 任务投递：登记回填行的事务提交后投递，任务 ID 为 {@code
 * knowledge-ontology-backfill:{backfillId}}。
 *
 * <p>独立于 {@link OntologyBackfillService}：演进、提案审批与发布（{@code TrustedKnowledgeStore}）都要投递回填，而回填服务依赖
 * {@code TrustedKnowledgeStore} 的实例收敛 SQL，放在一起会形成循环依赖。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class OntologyBackfillQueue {

    public static final String TASK_TYPE = "KNOWLEDGE_ONTOLOGY_BACKFILL";
    private static final String TASK_ID_PREFIX = "knowledge-ontology-backfill:";

    private final TaskQueue taskQueue;

    /** BACKFILL 任务载荷。 */
    public record BackfillPayload(Long knowledgeBaseId, UUID backfillId) {}

    public static String taskId(UUID backfillId) {
        return TASK_ID_PREFIX + backfillId;
    }

    /** 当前事务提交后投递。投递失败只告警，回填行保持 PENDING，可由后台手动重试。 */
    public void enqueueAfterCommit(Long knowledgeBaseId, UUID backfillId) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            throw new IllegalStateException("本体回填投递必须在事务中执行");
        }
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        enqueue(knowledgeBaseId, backfillId);
                    }
                });
    }

    private void enqueue(Long knowledgeBaseId, UUID backfillId) {
        try {
            taskQueue.enqueue(
                    new AsyncTaskMessage(
                            taskId(backfillId),
                            TASK_TYPE,
                            JsonUtils.toJsonString(
                                    new BackfillPayload(knowledgeBaseId, backfillId)),
                            5,
                            3,
                            0,
                            LocalDateTime.now(),
                            null));
        } catch (RuntimeException ex) {
            log.warn(
                    "[OntologyBackfill] 回填任务投递失败: knowledgeBaseId={}, backfillId={}",
                    knowledgeBaseId,
                    backfillId,
                    ex);
        }
    }
}
