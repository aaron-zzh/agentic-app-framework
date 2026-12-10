package com.xuejiai.aaf.module.knowledge.service;

import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.crud.definition.CrudOperation;
import com.xuejiai.aaf.framework.crud.enforcement.AccessMode;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyProposalService;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyProposalService.ActorRef;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyProposalService.ProposalDraft;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyProposal;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeOntologyProposalRepository;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyActionVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyProposalCreateDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyProposalUpdateDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyProposalVO;

/**
 * 本体变更提案后台资源。
 *
 * <ul>
 *   <li>创建：校验知识库可维护后委托 {@link OntologyProposalService#propose}（锁内试算、查重、影响统计与基线），不经 JPA 插入。
 *   <li>更新：只允许 PENDING 提案保存审核意见，供驳回前先保存理由。
 *   <li>通过 / 驳回：委托提案服务；通过时提案可能因基线过期置为 EXPIRED，由调用方提示用户；驳回以已保存的审核意见为 comment。
 * </ul>
 */
@Service
@Transactional(readOnly = true)
public class KnowledgeOntologyProposalService
        extends KnowledgeOntologyAdminCrudService<
                KnowledgeOntologyProposal,
                KnowledgeOntologyProposalVO,
                KnowledgeOntologyProposalCreateDTO,
                KnowledgeOntologyProposalUpdateDTO> {

    private final KnowledgeOntologyProposalRepository repository;
    private final OntologyProposalService proposalService;

    public KnowledgeOntologyProposalService(
            KnowledgeOntologyProposalRepository repository,
            OntologyProposalService proposalService,
            KnowledgeBaseService knowledgeBaseService,
            OperatorContext operatorContext) {
        super(knowledgeBaseService, operatorContext);
        this.repository = repository;
        this.proposalService = proposalService;
    }

    @Override
    protected KnowledgeOntologyProposalRepository getRepository() {
        return repository;
    }

    @Override
    protected KnowledgeOntologyProposalVO toVO(KnowledgeOntologyProposal entity) {
        return new KnowledgeOntologyProposalVO(
                entity.getId(),
                entity.getStableId(),
                entity.getKnowledgeBaseId(),
                entity.getChangeType(),
                entity.getTargetKind(),
                entity.getSourceCode(),
                entity.getTargetCode(),
                entity.getPayload(),
                entity.getReason(),
                entity.getImpact(),
                entity.getBaseVersionNo(),
                entity.getOrigin(),
                entity.getStatus(),
                entity.getResultVersionId(),
                entity.getReviewComment(),
                entity.getReviewedBy(),
                entity.getReviewedAt(),
                entity.getCreateByType(),
                entity.getCreateBy(),
                entity.getCreateTime(),
                null);
    }

    @Override
    protected Long knowledgeBaseIdOf(KnowledgeOntologyProposal entity) {
        return entity.getKnowledgeBaseId();
    }

    @Override
    protected List<String> optionSearchFields() {
        return List.of("sourceCode", "targetCode", "reason");
    }

    /** 管理员创建提案：创建权限与维护模式按请求级授权，知识库按 UPDATE 对象级授权。 */
    @Override
    @Transactional
    public KnowledgeOntologyProposalVO create(KnowledgeOntologyProposalCreateDTO request) {
        enforce(CrudOperation.CREATE, AccessMode.ADMIN_MAINTENANCE);
        requireKnowledgeBaseMaintainable(request.knowledgeBaseId());
        var proposalId =
                proposalService.propose(
                        request.knowledgeBaseId(),
                        new ProposalDraft(
                                request.changeType(),
                                request.targetKind(),
                                request.sourceCode(),
                                request.targetCode(),
                                request.payload() == null ? Map.of() : request.payload(),
                                request.reason()),
                        ActorRef.human(currentUserId()));
        var primaryId =
                repository
                        .findByStableId(proposalId)
                        .map(KnowledgeOntologyProposal::getId)
                        .orElseThrow(() -> new IllegalStateException("提案写入后不可见: " + proposalId));
        return getByIdWithAccess(
                primaryId, "detail", CrudOperation.GET, AccessMode.ADMIN_MAINTENANCE);
    }

    @Override
    @Transactional
    public KnowledgeOntologyProposalVO update(Long id, KnowledgeOntologyProposalUpdateDTO request) {
        return updateWithAccess(id, request, AccessMode.ADMIN_MAINTENANCE);
    }

    /** 只允许待审核提案保存审核意见。 */
    @Override
    protected void updateEntity(
            KnowledgeOntologyProposal entity, KnowledgeOntologyProposalUpdateDTO request) {
        if (!OntologyProposalService.PENDING.equals(entity.getStatus())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "仅待审核提案可修改审核意见");
        }
        var comment = request.reviewComment() == null ? null : request.reviewComment().strip();
        entity.setReviewComment(comment == null || comment.isEmpty() ? null : comment);
    }

    /** 审核通过；返回 EXPIRED 表示基线过期，提案已置为失效且本体未变。 */
    @Transactional
    public KnowledgeOntologyActionVO approve(Long id) {
        var proposal = requireActionTarget(id);
        var result =
                proposalService.approve(proposal.getStableId(), ActorRef.human(currentUserId()));
        return new KnowledgeOntologyActionVO(id, result.status());
    }

    /** 驳回：以已保存的审核意见作为 comment，意见为空时提案服务拒绝执行。 */
    @Transactional
    public KnowledgeOntologyActionVO reject(Long id) {
        var proposal = requireActionTarget(id);
        if (proposal.getReviewComment() == null || proposal.getReviewComment().isBlank()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "请先在审核意见中填写驳回理由并保存");
        }
        proposalService.reject(
                proposal.getStableId(),
                proposal.getReviewComment(),
                ActorRef.human(currentUserId()));
        return new KnowledgeOntologyActionVO(id, OntologyProposalService.REJECTED);
    }
}
