package com.xuejiai.aaf.module.knowledge.service;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyVersion;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeOntologyVersionRepository;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyVersionVO;

/** 本体版本后台只读资源。 */
@Service
@Transactional(readOnly = true)
public class KnowledgeOntologyVersionService
        extends KnowledgeOntologyAdminCrudService<
                KnowledgeOntologyVersion, KnowledgeOntologyVersionVO, Void, Void> {

    private final KnowledgeOntologyVersionRepository repository;

    public KnowledgeOntologyVersionService(
            KnowledgeOntologyVersionRepository repository,
            KnowledgeBaseService knowledgeBaseService,
            OperatorContext operatorContext) {
        super(knowledgeBaseService, operatorContext);
        this.repository = repository;
    }

    @Override
    protected KnowledgeOntologyVersionRepository getRepository() {
        return repository;
    }

    @Override
    protected KnowledgeOntologyVersionVO toVO(KnowledgeOntologyVersion entity) {
        return new KnowledgeOntologyVersionVO(
                entity.getId(),
                entity.getStableId(),
                entity.getKnowledgeBaseId(),
                entity.getVersionNo(),
                entity.getStatus(),
                entity.getTriggerType(),
                entity.getTriggerRefId(),
                entity.getSnapshotDigest(),
                entity.getChangeSummary(),
                entity.getSnapshot(),
                entity.getCreateTime(),
                entity.getSupersededAt(),
                null);
    }

    @Override
    protected Long knowledgeBaseIdOf(KnowledgeOntologyVersion entity) {
        return entity.getKnowledgeBaseId();
    }
}
