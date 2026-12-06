package com.xuejiai.aaf.module.knowledge.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyBackfillQueue;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyBackfillQueue.BackfillPayload;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyBackfillService;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyEvolutionService;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyEvolutionService.EvolvePayload;
import com.xuejiai.aaf.framework.task.queue.TaskHandler;

import lombok.RequiredArgsConstructor;

/** 知识库本体异步任务处理器：委托 framework 本体服务执行，失败由任务队列统一重试。 */
public final class KnowledgeOntologyTaskHandlers {

    private KnowledgeOntologyTaskHandlers() {}

    /** {@code KNOWLEDGE_ONTOLOGY_EVOLVE}：发布提交后的本体演进，按知识库串行（本体行锁），重复执行幂等。 */
    @Service
    @RequiredArgsConstructor
    public static class EvolveHandler implements TaskHandler {

        private final OntologyEvolutionService evolutionService;

        @Override
        public String taskType() {
            return OntologyEvolutionService.TASK_TYPE;
        }

        @Override
        public String handle(String taskId, String payloadJson) {
            var payload = JsonUtils.parseObject(payloadJson, EvolvePayload.class);
            if (payload == null
                    || payload.knowledgeBaseId() == null
                    || payload.knowledgeBaseId() <= 0
                    || payload.runId() == null
                    || !OntologyEvolutionService.taskId(payload.knowledgeBaseId(), payload.runId())
                            .equals(taskId)) {
                throw exception(GlobalErrorCode.BAD_REQUEST);
            }
            return JsonUtils.toJsonString(evolutionService.evolve(payload.knowledgeBaseId()));
        }
    }

    /** {@code KNOWLEDGE_ONTOLOGY_BACKFILL}：实例收敛到当前本体；失败时回填置为 FAILED 并抛出，由任务队列重试，已成功的回填重复执行直接返回。 */
    @Service
    @RequiredArgsConstructor
    public static class BackfillHandler implements TaskHandler {

        private final OntologyBackfillService backfillService;

        @Override
        public String taskType() {
            return OntologyBackfillQueue.TASK_TYPE;
        }

        @Override
        public String handle(String taskId, String payloadJson) {
            var payload = JsonUtils.parseObject(payloadJson, BackfillPayload.class);
            if (payload == null
                    || payload.knowledgeBaseId() == null
                    || payload.knowledgeBaseId() <= 0
                    || payload.backfillId() == null
                    || !OntologyBackfillQueue.taskId(payload.backfillId()).equals(taskId)) {
                throw exception(GlobalErrorCode.BAD_REQUEST);
            }
            return JsonUtils.toJsonString(backfillService.execute(payload.backfillId()));
        }
    }
}
