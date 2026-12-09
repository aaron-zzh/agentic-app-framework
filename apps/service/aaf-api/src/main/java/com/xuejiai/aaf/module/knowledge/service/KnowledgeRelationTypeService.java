package com.xuejiai.aaf.module.knowledge.service;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeRelationType;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeRelationTypeRepository;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeRelationTypeVO;

/** 本体关系类型后台只读资源；变更走提案。 */
@Service
@Transactional(readOnly = true)
public class KnowledgeRelationTypeService
        extends KnowledgeOntologyAdminCrudService<
                KnowledgeRelationType, KnowledgeRelationTypeVO, Void, Void> {

    private final KnowledgeRelationTypeRepository repository;

    public KnowledgeRelationTypeService(
            KnowledgeRelationTypeRepository repository,
            KnowledgeBaseService knowledgeBaseService,
            OperatorContext operatorContext) {
        super(knowledgeBaseService, operatorContext);
        this.repository = repository;
    }

    @Override
    protected KnowledgeRelationTypeRepository getRepository() {
        return repository;
    }

    @Override
    protected KnowledgeRelationTypeVO toVO(KnowledgeRelationType entity) {
        return new KnowledgeRelationTypeVO(
                entity.getId(),
                entity.getStableId(),
                entity.getKnowledgeBaseId(),
                entity.getCode(),
                entity.getDisplayName(),
                entity.getDefinition(),
                entity.getAllowsEntityObject(),
                entity.getAllowsLiteralObject(),
                entity.getSymmetric(),
                entity.getInverseDisplayName(),
                entity.getSubjectTypeCodes(),
                entity.getObjectTypeCodes(),
                entity.getSource(),
                entity.getStatus(),
                entity.getRedirectToCode(),
                entity.getIntroducedVersionNo(),
                entity.getChangedVersionNo(),
                entity.getCreateTime(),
                null);
    }

    @Override
    protected Long knowledgeBaseIdOf(KnowledgeRelationType entity) {
        return entity.getKnowledgeBaseId();
    }

    /** 选项文案为“中文名（编码）”，如“包含（CONTAINS）”。 */
    @Override
    protected ResourceRefDTO toOption(KnowledgeRelationType entity) {
        return new ResourceRefDTO(
                entity.getId(), typeOptionLabel(entity.getDisplayName(), entity.getCode()), null);
    }
}
