package com.xuejiai.aaf.module.knowledge.controller;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.model.PageParam;
import com.xuejiai.aaf.common.model.PageResult;
import com.xuejiai.aaf.common.model.Result;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.framework.crud.BaseCrudService;
import com.xuejiai.aaf.framework.crud.enforcement.AccessMode;
import com.xuejiai.aaf.framework.logging.OperationLog;
import com.xuejiai.aaf.framework.logging.OperationType;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeBase;
import com.xuejiai.aaf.module.knowledge.enums.KnowledgeFileCategory;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeBaseService;
import com.xuejiai.aaf.module.knowledge.vo.BatchImportProgressVO;
import com.xuejiai.aaf.module.knowledge.vo.CreateKnowledgeBaseRequest;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeBaseMaintenancePageDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeBaseMaintenanceVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeBaseStatsVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeBaseUpdateDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeBaseVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeChunkVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeDocumentLibraryImportDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeDocumentLibraryImportVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeDocumentVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeFactPageVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeFactQueryDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeGraphVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeGraphVO.GraphProjectionStatusVO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeOntologyActionDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeSearchDTO;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeSearchResponseVO;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;

/** 知识库管理接口；标准 CRUD 统一由 BaseCrud 提供。 */
@Tag(name = "知识库管理")
@RestController
@RequestMapping("/api/knowledge-bases")
@RequiredArgsConstructor
public class KnowledgeBaseController
        extends BaseCrudController<
                KnowledgeBase,
                KnowledgeBaseVO,
                CreateKnowledgeBaseRequest,
                KnowledgeBaseUpdateDTO,
                PageParam> {

    private final KnowledgeBaseService knowledgeBaseService;
    private final HttpServletRequest httpRequest;

    @Override
    protected BaseCrudService<
                    KnowledgeBase,
                    KnowledgeBaseVO,
                    CreateKnowledgeBaseRequest,
                    KnowledgeBaseUpdateDTO,
                    PageParam>
            getService() {
        return knowledgeBaseService;
    }

    /**
     * 更新知识库。
     *
     * <p>携带治理 Header {@code X-AAF-Access-Mode: admin-maintenance} 时走治理入口，只能修改社区配置；
     * 权限由 CRUD 安全管线按 {@code system:knowledge-base:access-mode:admin-maintenance} 校验。默认访问下社区配置只允许所有者修改。
     */
    @Override
    @Operation(summary = "更新知识库")
    @PreAuthorize("isAuthenticated()")
    @PutMapping("/{id}")
    public Result<KnowledgeBaseVO> update(
            @Parameter(description = "知识库 ID") @PathVariable Long id,
            @Validated @RequestBody KnowledgeBaseUpdateDTO request) {
        return Result.success(
                governanceRequested()
                        ? knowledgeBaseService.updateGovernance(id, request)
                        : knowledgeBaseService.update(id, request));
    }

    /** 只识别 admin-maintenance；是否有权使用由 CRUD 安全管线的访问模式权限码判定。 */
    private boolean governanceRequested() {
        var value = httpRequest.getHeader(AccessMode.HTTP_HEADER);
        if (value == null || value.isBlank()) {
            return false;
        }
        if (!AccessMode.ADMIN_MAINTENANCE.permissionSegment().equals(value.trim())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "不支持的 CRUD 访问模式");
        }
        return true;
    }

    @Operation(summary = "后台运维知识库列表")
    @PreAuthorize("hasAnyRole('ORG_ADMIN', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/maintenance")
    public Result<PageResult<KnowledgeBaseMaintenanceVO>> maintenancePage(
            @Valid KnowledgeBaseMaintenancePageDTO request) {
        return Result.success(knowledgeBaseService.pageMaintenance(request));
    }

    @Operation(summary = "后台运维知识库详情")
    @PreAuthorize("hasAnyRole('ORG_ADMIN', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/maintenance/{id}")
    public Result<KnowledgeBaseMaintenanceVO> maintenanceDetail(@PathVariable Long id) {
        return Result.success(knowledgeBaseService.getMaintenance(id));
    }

    @Operation(summary = "后台运维知识库统计")
    @PreAuthorize("hasAnyRole('ORG_ADMIN', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/maintenance/{id}/stats")
    public Result<KnowledgeBaseStatsVO> maintenanceStats(@PathVariable Long id) {
        return Result.success(knowledgeBaseService.getMaintenanceStats(id));
    }

    @Operation(summary = "后台运维知识库文档列表")
    @PreAuthorize("hasAnyRole('ORG_ADMIN', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/maintenance/{id}/documents")
    public Result<PageResult<KnowledgeDocumentVO>> maintenanceDocuments(
            @PathVariable Long id, Pageable pageable) {
        return Result.success(knowledgeBaseService.listMaintenanceDocuments(id, pageable));
    }

    @Operation(summary = "后台重试失败知识库文档")
    @OperationLog(
            module = "知识库",
            type = OperationType.OTHER,
            description = "后台重试失败知识库文档",
            bizNo = "#{p1}")
    @PreAuthorize("hasAnyRole('ORG_ADMIN', 'ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/maintenance/{id}/documents/{documentId}/retry")
    public Result<KnowledgeDocumentVO> retryMaintenanceDocument(
            @PathVariable Long id, @PathVariable Long documentId) {
        return Result.success(knowledgeBaseService.retryMaintenanceDocument(id, documentId));
    }

    @Operation(summary = "知识库统计信息")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/{id}/stats")
    public Result<KnowledgeBaseStatsVO> stats(@PathVariable Long id) {
        return Result.success(knowledgeBaseService.getStats(id));
    }

    @Operation(summary = "授权多库检索")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/search")
    public Result<KnowledgeSearchResponseVO> search(
            @Valid @RequestBody KnowledgeSearchDTO request) {
        return Result.success(knowledgeBaseService.search(request));
    }

    @Operation(summary = "查询知识图谱")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/{id}/graph")
    public Result<KnowledgeGraphVO> graph(@PathVariable Long id) {
        return Result.success(knowledgeBaseService.getGraph(id));
    }

    @Operation(summary = "按实体类型与关系类型查询当前事实（PostgreSQL 真理源，键集分页）")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/{id}/facts")
    public Result<KnowledgeFactPageVO> facts(
            @PathVariable Long id, @Valid KnowledgeFactQueryDTO request) {
        return Result.success(knowledgeBaseService.queryFacts(id, request));
    }

    @Operation(summary = "知识库所有者重建知识图投影")
    @OperationLog(
            module = "知识库",
            type = OperationType.OTHER,
            description = "重建知识图投影",
            bizNo = "#{p0}")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/{id}/graph/rebuild")
    public Result<GraphProjectionStatusVO> rebuildOwnGraphProjection(
            @PathVariable Long id,
            @RequestHeader("Idempotency-Key") @NotBlank @Size(max = 200) String requestKey) {
        return Result.success(knowledgeBaseService.rebuildOwnGraphProjection(id, requestKey));
    }

    @Operation(summary = "查询知识图投影状态")
    @PreAuthorize("hasAnyRole('ORG_ADMIN', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/{id}/graph-projection/status")
    public Result<GraphProjectionStatusVO> graphProjectionStatus(@PathVariable Long id) {
        return Result.success(knowledgeBaseService.getGraphProjectionStatus(id));
    }

    @Operation(summary = "重建知识图投影")
    @OperationLog(
            module = "知识库",
            type = OperationType.OTHER,
            description = "重建知识图投影",
            bizNo = "#{p0}")
    @PreAuthorize("hasAnyRole('ORG_ADMIN', 'ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/{id}/graph-projection/rebuild")
    public Result<GraphProjectionStatusVO> rebuildGraphProjection(
            @PathVariable Long id,
            @RequestHeader("Idempotency-Key") @NotBlank @Size(max = 200) String requestKey) {
        return Result.success(knowledgeBaseService.rebuildGraphProjection(id, requestKey));
    }

    @Operation(summary = "查询知识库向量投影状态")
    @PreAuthorize("hasAnyRole('ORG_ADMIN', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/{id}/vector-projection/status")
    public Result<GraphProjectionStatusVO> vectorProjectionStatus(@PathVariable Long id) {
        return Result.success(knowledgeBaseService.getVectorProjectionStatus(id));
    }

    @Operation(summary = "重建知识库向量投影（同步，按当前全局向量模型重新生成向量并计费）")
    @OperationLog(
            module = "知识库",
            type = OperationType.OTHER,
            description = "重建知识库向量投影",
            bizNo = "#{p0}")
    @PreAuthorize("hasAnyRole('ORG_ADMIN', 'ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/{id}/vector-projection/rebuild")
    public Result<GraphProjectionStatusVO> rebuildVectorProjection(@PathVariable Long id) {
        return Result.success(knowledgeBaseService.rebuildVectorProjection(id));
    }

    @Operation(
            summary = "重算知识库社区",
            description = "仅已开启社区的库；写入待重算标记，由社区调度防抖后执行，摘要费用记到知识库所有者")
    @OperationLog(
            module = "知识库",
            type = OperationType.OTHER,
            description = "重算知识库社区",
            bizNo = "#{p0.id}")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/actions/rebuild-community")
    public Result<KnowledgeBaseVO> rebuildCommunity(
            @Valid @RequestBody KnowledgeOntologyActionDTO request) {
        return Result.success(knowledgeBaseService.requestCommunityRebuild(request.id()));
    }

    @Operation(summary = "知识库文档列表（fileCategory：MODEL_3D 仅 glTF 模型，DOCUMENT 其余类型，缺省全部）")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/{id}/documents")
    public Result<PageResult<KnowledgeDocumentVO>> documents(
            @PathVariable Long id,
            @RequestParam(required = false) KnowledgeFileCategory fileCategory,
            Pageable pageable) {
        return Result.success(knowledgeBaseService.listDocuments(id, fileCategory, pageable));
    }

    @Operation(summary = "读取知识库 glTF 模型文档原文件（仅 glb、gltf）")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/{id}/documents/{documentId}/content")
    public ResponseEntity<Resource> documentContent(
            @PathVariable Long id, @PathVariable Long documentId) {
        var content = knowledgeBaseService.openModelContent(id, documentId);
        var disposition =
                ContentDisposition.inline()
                        .filename(content.filename(), StandardCharsets.UTF_8)
                        .build();
        var response =
                ResponseEntity.ok()
                        .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                        .header("X-Content-Type-Options", "nosniff")
                        .contentType(MediaType.parseMediaType(content.contentType()));
        if (content.size() != null) {
            response.contentLength(content.size());
        }
        return response.body(new InputStreamResource(content.input()));
    }

    @Operation(summary = "知识库文档详情")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/{id}/documents/{documentId}")
    public Result<KnowledgeDocumentVO> document(
            @PathVariable Long id, @PathVariable Long documentId) {
        return Result.success(knowledgeBaseService.getDocument(id, documentId));
    }

    @Operation(summary = "知识库文档分块列表（当前发布代际，只读）")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/{id}/documents/{documentId}/chunks")
    public Result<PageResult<KnowledgeChunkVO>> documentChunks(
            @PathVariable Long id, @PathVariable Long documentId, Pageable pageable) {
        return Result.success(knowledgeBaseService.listDocumentChunks(id, documentId, pageable));
    }

    @Operation(summary = "启用或停用知识库文档分块")
    @OperationLog(
            module = "知识库",
            type = OperationType.UPDATE,
            description = "启用或停用知识库文档分块",
            bizNo = "#{p2}")
    @PreAuthorize("isAuthenticated()")
    @PatchMapping("/{id}/documents/{documentId}/chunks/{chunkId}/enabled")
    public Result<Void> setChunkEnabled(
            @PathVariable Long id,
            @PathVariable Long documentId,
            @PathVariable UUID chunkId,
            @RequestParam boolean enabled) {
        knowledgeBaseService.setChunkEnabled(id, documentId, chunkId, enabled);
        return Result.success();
    }

    @Operation(summary = "删除知识库文档")
    @PreAuthorize("isAuthenticated()")
    @DeleteMapping("/{id}/documents/{documentId}")
    public Result<Void> deleteDocument(@PathVariable Long id, @PathVariable Long documentId) {
        knowledgeBaseService.deleteDocument(id, documentId);
        return Result.success();
    }

    @Operation(summary = "重试失败知识库文档")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/{id}/documents/{documentId}/retry")
    public Result<KnowledgeDocumentVO> retryDocument(
            @PathVariable Long id, @PathVariable Long documentId) {
        return Result.success(knowledgeBaseService.retryDocument(id, documentId));
    }

    @Operation(summary = "批量上传文档")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/{id}/documents/batch")
    public Result<List<KnowledgeDocumentVO>> batchImport(
            @PathVariable Long id, @RequestParam("files") MultipartFile[] files) {
        return Result.success(knowledgeBaseService.batchImportDocuments(id, files));
    }

    @Operation(summary = "从文档库导入文档")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/{id}/documents/from-docs")
    public Result<KnowledgeDocumentLibraryImportVO> importFromDocs(
            @PathVariable Long id, @Valid @RequestBody KnowledgeDocumentLibraryImportDTO request) {
        return Result.success(
                knowledgeBaseService.importLibraryDocuments(id, request.documentIds()));
    }

    @Operation(summary = "查询文档处理进度")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/{id}/documents/progress")
    public Result<BatchImportProgressVO> importProgress(@PathVariable Long id) {
        return Result.success(knowledgeBaseService.getImportProgress(id));
    }
}
