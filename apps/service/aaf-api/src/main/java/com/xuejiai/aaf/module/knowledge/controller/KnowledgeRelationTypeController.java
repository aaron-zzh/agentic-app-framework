package com.xuejiai.aaf.module.knowledge.controller;

import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeRelationType;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeRelationTypeService;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeRelationTypeVO;

import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** ；读取统一走 ADMIN_MAINTENANCE。 */
@Tag(name = "知识库关系类型")
@RestController
@RequestMapping("/api/knowledge/relation-types")
@RequiredArgsConstructor
public class KnowledgeRelationTypeController extends BaseCrudController<KnowledgeRelationType, KnowledgeRelationTypeVO, Void, Void, PageParam> {

    private final KnowledgeRelationTypeService service;

    @Override
    protected KnowledgeRelationTypeService getService() {
        return service;
    }
}