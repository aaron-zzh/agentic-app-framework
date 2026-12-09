package com.xuejiai.aaf.module.asset.controller;

import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.xuejiai.aaf.common.model.Result;
import com.xuejiai.aaf.framework.crud.BaseCrudController;
import com.xuejiai.aaf.module.asset.AssetModelCrudConfiguration;
import com.xuejiai.aaf.module.asset.domain.AssetModel;
import com.xuejiai.aaf.module.asset.service.AssetModelFileService;
import com.xuejiai.aaf.module.asset.service.AssetModelService;
import com.xuejiai.aaf.module.asset.vo.AssetModelActionDTO;
import com.xuejiai.aaf.module.asset.vo.AssetModelCreateDTO;
import com.xuejiai.aaf.module.asset.vo.AssetModelFileVO;
import com.xuejiai.aaf.module.asset.vo.AssetModelPageDTO;
import com.xuejiai.aaf.module.asset.vo.AssetModelUpdateDTO;
import com.xuejiai.aaf.module.asset.vo.AssetModelVO;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** 3D 模型资产 CRUD 接口。 */
@Tag(name = "3D 模型资产")
@RestController
@RequestMapping(AssetModelCrudConfiguration.BASE_PATH)
@RequiredArgsConstructor
public class AssetModelController
        extends BaseCrudController<
                AssetModel,
                AssetModelVO,
                AssetModelCreateDTO,
                AssetModelUpdateDTO,
                AssetModelPageDTO> {

    private final AssetModelService service;
    private final AssetModelFileService fileService;

    @Override
    protected AssetModelService getService() {
        return service;
    }

    @Operation(summary = "上传并校验模型文件（不建资产）")
    @PreAuthorize(
            "hasPermission(null, 'asset:model:create') or hasPermission(null, 'asset:model:update')")
    @PostMapping(path = "/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Result<AssetModelFileVO> uploadFile(@RequestParam("file") MultipartFile file) {
        return Result.success(fileService.upload(file));
    }

    @Operation(summary = "重新解析当前模型文件")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/actions/reparse")
    public Result<AssetModelVO> reparse(@Valid @RequestBody AssetModelActionDTO request) {
        return Result.success(service.reparse(request.id()));
    }

    @Operation(summary = "重新同步到已绑定的知识库（重新向量化）")
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/actions/resync")
    public Result<AssetModelVO> resync(@Valid @RequestBody AssetModelActionDTO request) {
        return Result.success(service.resync(request.id()));
    }

    @Operation(summary = "读取模型文件（管理后台预览）")
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/{id}/file")
    public ResponseEntity<Resource> file(@PathVariable Long id) {
        return AssetModelFileResponses.inline(service.openFile(id));
    }
}
