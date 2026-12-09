package com.xuejiai.aaf.module.knowledge.service;

import java.util.List;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyBackfillQueue;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyBackfill;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeOntologyBackfillRepository;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyActionVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyBackfillVO;

/** 本体回填后台资源：只读，另提供手动重试动作。 */
@Service
@Transactional(readOnly = true)
public class KnowledgeOntologyBackfillService
        extends KnowledgeOntologyAdminCrudService<
                KnowledgeOntologyBackfill, KnowledgeOntologyBackfillVO, Void, Void> {

    /** 投递失败停在 PENDING、执行失败为 FAILED，两者可手动重新投递；RUNNING 与 SUCCEEDED 不可。 */
    private static final Set<String> RETRYABLE_STATUSES = Set.of("PENDING", "FAILED");

    private final KnowledgeOntologyBackfillRepository repository;
    private final OntologyBackfillQueue backfillQueue;

    public KnowledgeOntologyBackfillService(
            KnowledgeOntologyBackfillRepository repository,
            OntologyBackfillQueue backfillQueue,
            KnowledgeBaseService knowledgeBaseService,
            OperatorContext operatorContext) {
        super(knowledgeBaseService, operatorContext);
        this.repository = repository;
        this.backfillQueue = backfillQueue;
    }

    @Override
    protected KnowledgeOntologyBackfillRepository getRepository() {
        return repository;
    }

    @Override
    protected KnowledgeOntologyBackfillVO toVO(KnowledgeOntologyBackfill entity) {
        return new KnowledgeOntologyBackfillVO(
                entity.getId(),
                entity.getStableId(),
                entity.getKnowledgeBaseId(),
                entity.getTargetVersionId(),
                entity.getTargetVersionNo(),
                entity.getTriggerKey(),
                entity.getStatus(),
                entity.getAttempt(),
                entity.getAffected(),
                entity.getErrorMessage(),
                entity.getStartedAt(),
                entity.getFinishedAt(),
                entity.getCreateTime(),
                null);
    }

    @Override
    protected Long knowledgeBaseIdOf(KnowledgeOntologyBackfill entity) {
        return entity.getKnowledgeBaseId();
    }

    @Override
    protected List<String> optionSearchFields() {
        return List.of("triggerKey");
    }

    /** 手动重试：事务提交后按原任务 ID 重新投递；回填服务对已成功的回填直接返回，重复投递幂等。 */
    @Transactional
    public KnowledgeOntologyActionVO retry(Long id) {
        var backfill = requireActionTarget(id);
        if (!RETRYABLE_STATUSES.contains(backfill.getStatus())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "仅待执行或失败的回填可重试");
        }
        backfillQueue.enqueueAfterCommit(backfill.getKnowledgeBaseId(), backfill.getStableId());
        return new KnowledgeOntologyActionVO(id, backfill.getStatus());
    }
}
