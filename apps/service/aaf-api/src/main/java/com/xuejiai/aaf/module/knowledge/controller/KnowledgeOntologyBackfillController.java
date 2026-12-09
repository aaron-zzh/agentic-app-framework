package com.xuejiai.aaf.module.knowledge.controller;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.common.model.Result;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyBackfill;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeOntologyBackfillService;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyActionDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyActionVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyBackfillVO;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** 本体回填后台接口：只读列表与手动重试动作。 */
@Tag(name = "知识库本体回填")
@RestController
@RequestMapping("/api/knowledge/ontology-backfills")
@RequiredArgsConstructor
public class KnowledgeOntologyBackfillController
        extends BaseCrudController<
                KnowledgeOntologyBackfill, KnowledgeOntologyBackfillVO, Void, Void, PageParam> {

    private final KnowledgeOntologyBackfillService service;

    @Override
    protected KnowledgeOntologyBackfillService getService() {
        return service;
    }

    @Operation(summary = "重试本体回填", description = "仅 PENDING / FAILED；提交后重新投递回填任务")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/actions/retry")
    public Result<KnowledgeOntologyActionVO> retry(
            @Valid @RequestBody KnowledgeOntologyActionDTO request) {
        return Result.success(service.retry(request.id()));
    }
}
