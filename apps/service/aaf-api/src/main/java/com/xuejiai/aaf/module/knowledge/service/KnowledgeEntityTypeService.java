package com.xuejiai.aaf.module.knowledge.service;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeEntityType;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeEntityTypeRepository;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeEntityTypeVO;

/** 本体实体类型后台只读资源；变更走提案。 */
@Service
@Transactional(readOnly = true)
public class KnowledgeEntityTypeService
        extends KnowledgeOntologyAdminCrudService<
                KnowledgeEntityType, KnowledgeEntityTypeVO, Void, Void> {

    private final KnowledgeEntityTypeRepository repository;

    public KnowledgeEntityTypeService(
            KnowledgeEntityTypeRepository repository,
            KnowledgeBaseService knowledgeBaseService,
            OperatorContext operatorContext) {
        super(knowledgeBaseService, operatorContext);
        this.repository = repository;
    }

    @Override
    protected KnowledgeEntityTypeRepository getRepository() {
        return repository;
    }

    @Override
    protected KnowledgeEntityTypeVO toVO(KnowledgeEntityType entity) {
        return new KnowledgeEntityTypeVO(
                entity.getId(),
                entity.getStableId(),
                entity.getKnowledgeBaseId(),
                entity.getCode(),
                entity.getDisplayName(),
                entity.getDefinition(),
                entity.getParentCode(),
                entity.getDepth(),
                entity.getSource(),
                entity.getStatus(),
                entity.getRedirectToCode(),
                entity.getProtectedItem(),
                entity.getIntroducedVersionNo(),
                entity.getChangedVersionNo(),
                entity.getCreateTime(),
                null);
    }

    @Override
    protected Long knowledgeBaseIdOf(KnowledgeEntityType entity) {
        return entity.getKnowledgeBaseId();
    }

    /** 选项文案为“中文名（编码）”。 */
    @Override
    protected ResourceRefDTO toOption(KnowledgeEntityType entity) {
        return new ResourceRefDTO(
                entity.getId(), typeOptionLabel(entity.getDisplayName(), entity.getCode()), null);
    }
}
