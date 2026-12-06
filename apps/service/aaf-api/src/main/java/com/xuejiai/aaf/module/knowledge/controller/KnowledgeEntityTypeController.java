package com.xuejiai.aaf.module.knowledge.controller;

import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeEntityType;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeEntityTypeService;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeEntityTypeVO;

import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** ；读取统一走 ADMIN_MAINTENANCE。 */
@Tag(name = "知识库实体类型")
@RestController
@RequestMapping("/api/knowledge/entity-types")
@RequiredArgsConstructor
public class KnowledgeEntityTypeController extends BaseCrudController<KnowledgeEntityType, KnowledgeEntityTypeVO, Void, Void, PageParam> {

    private final KnowledgeEntityTypeService service;

    @Override
    protected KnowledgeEntityTypeService getService() {
        return service;
    }
}