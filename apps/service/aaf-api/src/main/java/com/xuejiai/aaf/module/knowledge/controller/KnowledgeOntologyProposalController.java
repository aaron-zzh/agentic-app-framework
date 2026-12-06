package com.xuejiai.aaf.module.knowledge.controller;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.common.model.Result;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyProposalService;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyProposal;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeOntologyProposalService;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyActionDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyActionVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyProposalCreateDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyProposalUpdateDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyProposalVO;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** 本体变更提案后台接口：标准 CRUD（创建、保存审核意见）与通过、驳回动作。 */
@Tag(name = "知识库本体变更提案")
@RestController
@RequestMapping("/api/knowledge/ontology-proposals")
@RequiredArgsConstructor
public class KnowledgeOntologyProposalController
        extends BaseCrudController<
                KnowledgeOntologyProposal,
                KnowledgeOntologyProposalVO,
                KnowledgeOntologyProposalCreateDTO,
                KnowledgeOntologyProposalUpdateDTO,
                PageParam> {

    static final String EXPIRED_MESSAGE = "提案已失效：基线版本之后涉及项已被修改，提案已置为失效，请按当前本体重新发起";

    private final KnowledgeOntologyProposalService service;

    @Override
    protected KnowledgeOntologyProposalService getService() {
        return service;
    }

    /**
     * 审核通过。基线过期时提案置为 EXPIRED 并提交（不抛异常，避免回滚失效状态），随后以错误结果返回，由通用动作组件提示用户。
     */
    @Operation(summary = "通过本体变更提案", description = "生成新本体版本并异步回填；基线过期时提示失效")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/actions/approve")
    public Result<KnowledgeOntologyActionVO> approve(
            @Valid @RequestBody KnowledgeOntologyActionDTO request) {
        var result = service.approve(request.id());
        if (OntologyProposalService.EXPIRED.equals(result.status())) {
            return Result.error(GlobalErrorCode.BAD_REQUEST, EXPIRED_MESSAGE);
        }
        return Result.success(result);
    }

    @Operation(summary = "驳回本体变更提案", description = "以已保存的审核意见作为驳回理由；本体与实例不变")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/actions/reject")
    public Result<KnowledgeOntologyActionVO> reject(
            @Valid @RequestBody KnowledgeOntologyActionDTO request) {
        return Result.success(service.reject(request.id()));
    }
}