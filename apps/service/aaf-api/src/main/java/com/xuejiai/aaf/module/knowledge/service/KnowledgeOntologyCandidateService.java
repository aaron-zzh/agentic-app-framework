package com.xuejiai.aaf.module.knowledge.service;

import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyCandidate;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeOntologyCandidateRepository;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyActionVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyCandidateVO;

/** 本体候选后台资源：只读，另提供驳回动作。 */
@Service
@Transactional(readOnly = true)
public class KnowledgeOntologyCandidateService
        extends KnowledgeOntologyAdminCrudService<
                KnowledgeOntologyCandidate, KnowledgeOntologyCandidateVO, Void, Void> {

    private static final String OBSERVING = "OBSERVING";
    private static final String REJECTED = "REJECTED";

    private final KnowledgeOntologyCandidateRepository repository;
    private final OntologyStore ontologyStore;

    public KnowledgeOntologyCandidateService(
            KnowledgeOntologyCandidateRepository repository,
            OntologyStore ontologyStore,
            KnowledgeBaseService knowledgeBaseService,
            OperatorContext operatorContext) {
        super(knowledgeBaseService, operatorContext);
        this.repository = repository;
        this.ontologyStore = ontologyStore;
    }

    @Override
    protected KnowledgeOntologyCandidateRepository getRepository() {
        return repository;
    }

    @Override
    protected KnowledgeOntologyCandidateVO toVO(KnowledgeOntologyCandidate entity) {
        return new KnowledgeOntologyCandidateVO(
                entity.getId(),
                entity.getStableId(),
                entity.getKnowledgeBaseId(),
                entity.getKind(),
                entity.getNormalizedName(),
                entity.getDisplayName(),
                entity.getCodeSuggestion(),
                entity.getDefinition(),
                entity.getParentTypeCode(),
                entity.getStatus(),
                entity.getTargetCode(),
                entity.getSuspectTargetCode(),
                entity.getBlockedReason(),
                entity.getOccurrenceCount(),
                entity.getDocumentCount(),
                entity.getReviewedBy(),
                entity.getReviewComment(),
                entity.getCreateTime(),
                entity.getUpdateTime(),
                null);
    }

    @Override
    protected Long knowledgeBaseIdOf(KnowledgeOntologyCandidate entity) {
        return entity.getKnowledgeBaseId();
    }

    @Override
    protected List<String> optionSearchFields() {
        return List.of("displayName", "codeSuggestion");
    }

    /** 驳回观察中的候选：之后同写法出现不再计数，也不会自动生效；持本体行锁，与演进串行。 */
    @Transactional
    public KnowledgeOntologyActionVO reject(Long id) {
        var candidate = requireActionTarget(id);
        if (!OBSERVING.equals(candidate.getStatus())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "仅观察中的候选可驳回");
        }
        var lock = ontologyStore.lock(candidate.getKnowledgeBaseId());
        ontologyStore.rejectCandidate(lock, candidate.getStableId(), currentUserId());
        return new KnowledgeOntologyActionVO(id, REJECTED);
    }
}
