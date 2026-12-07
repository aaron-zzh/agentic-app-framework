package com.xuejiai.aaf.module.asset.controller;

import java.util.List;

import org.springframework.core.io.Resource;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.model.Result;
import com.xuejiai.aaf.module.asset.AssetModelCrudConfiguration;
import com.xuejiai.aaf.module.asset.service.AssetKnowledgeReadService;
import com.xuejiai.aaf.module.asset.vo.AssetKnowledgeProfileVO;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** 知识库侧读取资产：凭知识库读权限预览派生文档对应的模型，不要求资产权限（AC-18、AC-19）。 */
@Tag(name = "3D 模型资产（知识库侧）")
@RestController
@RequestMapping(AssetModelCrudConfiguration.BASE_PATH + "/knowledge/{knowledgeBaseId}")
@RequiredArgsConstructor
public class AssetKnowledgeController {

    private final AssetKnowledgeReadService readService;

    @Operation(summary = "读取派生文档对应的模型文件（知识库侧预览）")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/documents/{documentId}/file")
    public ResponseEntity<Resource> file(
            @PathVariable Long knowledgeBaseId, @PathVariable Long documentId) {
        return AssetModelFileResponses.inline(readService.openFile(knowledgeBaseId, documentId));
    }

    @Operation(summary = "批量读取派生文档对应的资产概要（知识库卡片）")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/profiles")
    public Result<List<AssetKnowledgeProfileVO>> profiles(
            @PathVariable Long knowledgeBaseId, @RequestParam List<Long> documentIds) {
        return Result.success(readService.listProfiles(knowledgeBaseId, documentIds));
    }
}
