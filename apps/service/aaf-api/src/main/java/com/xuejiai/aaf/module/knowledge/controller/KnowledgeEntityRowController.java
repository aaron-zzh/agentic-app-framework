package com.xuejiai.aaf.module.knowledge.controller;

import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeEntityRow;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeEntityRowService;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeEntityRowVO;

import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** 知识库实体后台只读列表；读取统一走 ADMIN_MAINTENANCE。 */
@Tag(name = "知识库实体")
@RestController
@RequestMapping("/api/knowledge/entities")
@RequiredArgsConstructor
public class KnowledgeEntityRowController
        extends BaseCrudController<
                KnowledgeEntityRow, KnowledgeEntityRowVO, Void, Void, PageParam> {

    private final KnowledgeEntityRowService service;

    @Override
    protected KnowledgeEntityRowService getService() {
        return service;
    }
}
