package com.xuejiai.aaf.module.knowledge.service;

import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeEntityRow;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeEntityRowRepository;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeEntityRowVO;

/** 知识库实体后台只读资源；实体由抽取与回填维护。 */
@Service
@Transactional(readOnly = true)
public class KnowledgeEntityRowService
        extends KnowledgeOntologyAdminCrudService<
                KnowledgeEntityRow, KnowledgeEntityRowVO, Void, Void> {

    private final KnowledgeEntityRowRepository repository;

    public KnowledgeEntityRowService(
            KnowledgeEntityRowRepository repository,
            KnowledgeBaseService knowledgeBaseService,
            OperatorContext operatorContext) {
        super(knowledgeBaseService, operatorContext);
        this.repository = repository;
    }

    @Override
    protected KnowledgeEntityRowRepository getRepository() {
        return repository;
    }

    @Override
    protected KnowledgeEntityRowVO toVO(KnowledgeEntityRow entity) {
        return new KnowledgeEntityRowVO(
                entity.getId(),
                entity.getStableId(),
                entity.getKnowledgeBaseId(),
                entity.getCanonicalName(),
                entity.getEntityTypeId(),
                entity.getEntityTypeCode(),
                entity.getEntityTypeName(),
                entity.getDescription(),
                entity.getReviewStatus(),
                entity.getCreateTime(),
                entity.getUpdateTime(),
                null);
    }

    @Override
    protected Long knowledgeBaseIdOf(KnowledgeEntityRow entity) {
        return entity.getKnowledgeBaseId();
    }

    @Override
    protected List<String> optionSearchFields() {
        return List.of("canonicalName", "entityTypeName", "entityTypeCode");
    }
}
