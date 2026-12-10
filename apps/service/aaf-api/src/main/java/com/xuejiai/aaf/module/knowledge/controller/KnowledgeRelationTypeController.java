package com.xuejiai.aaf.module.knowledge.controller;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.common.model.Result;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeRelationType;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeRelationTypeService;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeRelationTypeVO;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;

/** ；读取统一走 ADMIN_MAINTENANCE。 */
@Tag(name = "知识库关系类型")
@RestController
@RequestMapping("/api/knowledge/relation-types")
@RequiredArgsConstructor
public class KnowledgeRelationTypeController
        extends BaseCrudController<
                KnowledgeRelationType, KnowledgeRelationTypeVO, Void, Void, PageParam> {

    private static final String OPTIONS_KNOWLEDGE_BASE_PARAM = "knowledgeBaseId";

    private final KnowledgeRelationTypeService service;
    private final HttpServletRequest httpRequest;

    @Override
    protected KnowledgeRelationTypeService getService() {
        return service;
    }

    /**
     * 选择器选项。
     *
     * <p>附加查询参数 {@code knowledgeBaseId}（知识库 Long id 或 stable_id）时只列该知识库的关系类型； 方法签名须与基类一致以保持唯一
     * {@code GET /_options}，附加参数从请求读取。
     */
    @Override
    @Operation(summary = "选择器选项", description = "knowledgeBaseId 有值时只返回该知识库的关系类型")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/_options")
    public Result<List<ResourceRefDTO>> options(
            @Parameter(description = "搜索关键词") @RequestParam(required = false) String q,
            @Parameter(description = "返回数量，默认 20，最大 100") @RequestParam(defaultValue = "20")
                    Integer limit) {
        var knowledgeBaseId = httpRequest.getParameter(OPTIONS_KNOWLEDGE_BASE_PARAM);
        if (knowledgeBaseId == null || knowledgeBaseId.isBlank()) {
            return Result.success(service.options(q, limit));
        }
        return Result.success(service.options(q, limit, knowledgeBaseId));
    }
}
