package com.xuejiai.aaf.module.knowledge.controller;

import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeFactRow;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeFactRowService;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeFactRowVO;

import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** 知识库当前事实后台只读列表；读取统一走 ADMIN_MAINTENANCE。 */
@Tag(name = "知识库事实")
@RestController
@RequestMapping("/api/knowledge/facts")
@RequiredArgsConstructor
public class KnowledgeFactRowController
        extends BaseCrudController<KnowledgeFactRow, KnowledgeFactRowVO, Void, Void, PageParam> {

    private final KnowledgeFactRowService service;

    @Override
    protected KnowledgeFactRowService getService() {
        return service;
    }
}
