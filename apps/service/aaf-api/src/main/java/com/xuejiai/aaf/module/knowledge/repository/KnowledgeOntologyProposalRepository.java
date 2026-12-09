package com.xuejiai.aaf.module.knowledge.repository;

import java.util.Optional;
import java.util.UUID;

import com.xuejiai.aaf.framework.crud.CrudEntityRepository;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyProposal;

/** 本体提案仓储。 */
public interface KnowledgeOntologyProposalRepository
        extends CrudEntityRepository<KnowledgeOntologyProposal> {

    /** 按业务键（UUID）查找提案，供提案创建后返回详情。 */
    Optional<KnowledgeOntologyProposal> findByStableId(UUID stableId);
}
