package com.xuejiai.aaf.module.knowledge.service;

import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeFactRow;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeFactRowRepository;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeFactRowVO;

/** 知识库事实后台只读资源（含失效事实，按 isCurrent 区分）；事实由抽取与回填维护。 */
@Service
@Transactional(readOnly = true)
public class KnowledgeFactRowService
        extends KnowledgeOntologyAdminCrudService<
                KnowledgeFactRow, KnowledgeFactRowVO, Void, Void> {

    private final KnowledgeFactRowRepository repository;

    public KnowledgeFactRowService(
            KnowledgeFactRowRepository repository,
            KnowledgeBaseService knowledgeBaseService,
            OperatorContext operatorContext) {
        super(knowledgeBaseService, operatorContext);
        this.repository = repository;
    }

    @Override
    protected KnowledgeFactRowRepository getRepository() {
        return repository;
    }

    @Override
    protected KnowledgeFactRowVO toVO(KnowledgeFactRow entity) {
        return new KnowledgeFactRowVO(
                entity.getId(),
                entity.getStableId(),
                entity.getKnowledgeBaseId(),
                entity.getSubjectName(),
                entity.getSubjectTypeId(),
                entity.getSubjectTypeName(),
                entity.getRelationTypeId(),
                entity.getRelationCode(),
                entity.getRelationName(),
                entity.getPredicateText(),
                entity.getClassification(),
                entity.getObjectKind(),
                entity.getObjectDisplay(),
                entity.getObjectTypeId(),
                entity.getObjectTypeName(),
                entity.getConfidence(),
                entity.getIsCurrent(),
                entity.getCreateTime(),
                null);
    }

    @Override
    protected Long knowledgeBaseIdOf(KnowledgeFactRow entity) {
        return entity.getKnowledgeBaseId();
    }

    /** 关键字匹配主体名称、谓词、客体与关系名称。 */
    @Override
    protected List<String> optionSearchFields() {
        return List.of("subjectName", "predicateText", "objectDisplay", "relationName");
    }
}
