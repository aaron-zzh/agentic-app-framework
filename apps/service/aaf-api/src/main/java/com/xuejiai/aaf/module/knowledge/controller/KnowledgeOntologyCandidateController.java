package com.xuejiai.aaf.module.knowledge.controller;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.common.model.Result;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyCandidate;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeOntologyCandidateService;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyActionDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyActionVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyCandidateVO;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** 本体候选后台接口：只读列表与驳回动作。 */
@Tag(name = "知识库本体候选")
@RestController
@RequestMapping("/api/knowledge/ontology-candidates")
@RequiredArgsConstructor
public class KnowledgeOntologyCandidateController
        extends BaseCrudController<
                KnowledgeOntologyCandidate, KnowledgeOntologyCandidateVO, Void, Void, PageParam> {

    private final KnowledgeOntologyCandidateService service;

    @Override
    protected KnowledgeOntologyCandidateService getService() {
        return service;
    }

    @Operation(summary = "驳回本体候选", description = "仅 OBSERVING 候选；要求知识库 update 与维护模式授权")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/actions/reject")
    public Result<KnowledgeOntologyActionVO> reject(
            @Valid @RequestBody KnowledgeOntologyActionDTO request) {
        return Result.success(service.reject(request.id()));
    }
}
