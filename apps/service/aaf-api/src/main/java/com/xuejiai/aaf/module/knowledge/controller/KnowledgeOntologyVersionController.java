package com.xuejiai.aaf.module.knowledge.controller;

import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyVersion;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeOntologyVersionService;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyVersionVO;

import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** ；读取统一走 ADMIN_MAINTENANCE。 */
@Tag(name = "知识库本体版本")
@RestController
@RequestMapping("/api/knowledge/ontology-versions")
@RequiredArgsConstructor
public class KnowledgeOntologyVersionController
        extends BaseCrudController<
                KnowledgeOntologyVersion, KnowledgeOntologyVersionVO, Void, Void, PageParam> {

    private final KnowledgeOntologyVersionService service;

    @Override
    protected KnowledgeOntologyVersionService getService() {
        return service;
    }
}
