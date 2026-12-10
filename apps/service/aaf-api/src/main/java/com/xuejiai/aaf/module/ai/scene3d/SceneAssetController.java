package com.xuejiai.aaf.module.ai.scene3d;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.model.Result;
import com.xuejiai.aaf.module.asset.api.AssetSceneApi;
import com.xuejiai.aaf.module.asset.api.AssetSceneApi.SceneAssetSummary;
import com.xuejiai.aaf.module.asset.api.SceneManifest;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/**
 * 3D 场景资产接口（AAF-133 D28、D30）：可选资产列表、资产组装的场景清单与场景用模型文件。
 *
 * <p>只要求登录；当前工作区与 PARSED 校验由 {@link AssetSceneApi} 统一完成，不满足一律 404，不区分"不存在"与"不属于当前工作区"。
 */
@Tag(name = "3D 场景")
@RestController
@RequestMapping("/api/scene3d/assets")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class SceneAssetController {

    private final AssetSceneApi assetSceneApi;

    @Operation(summary = "3D 场景可选资产列表")
    @GetMapping
    public Result<List<SceneAssetSummary>> list() {
        return Result.success(assetSceneApi.listParsed());
    }

    @Operation(summary = "获取资产的 3D 场景清单")
    @GetMapping("/{stableId}/manifest")
    public Result<SceneManifest> manifest(@PathVariable String stableId) {
        return Result.success(
                assetSceneApi
                        .findManifest(parse(stableId))
                        .orElseThrow(SceneAssetController::notFound));
    }

    @Operation(summary = "获取 3D 场景用模型文件")
    @GetMapping("/{stableId}/file")
    public ResponseEntity<Resource> file(@PathVariable String stableId) {
        var file =
                assetSceneApi.openFile(parse(stableId)).orElseThrow(SceneAssetController::notFound);
        var disposition =
                ContentDisposition.inline()
                        .filename(file.fileName(), StandardCharsets.UTF_8)
                        .build();
        var response =
                ResponseEntity.ok()
                        .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                        .header("X-Content-Type-Options", "nosniff")
                        .contentType(MediaType.parseMediaType(file.contentType()));
        if (file.size() >= 0) {
            response.contentLength(file.size());
        }
        return response.body(new InputStreamResource(file.content()));
    }

    /** 非法 stable_id 同样按 404 处理，不暴露格式差异。 */
    private static UUID parse(String stableId) {
        try {
            return UUID.fromString(stableId);
        } catch (IllegalArgumentException failure) {
            throw notFound();
        }
    }

    private static BusinessException notFound() {
        return new BusinessException(GlobalErrorCode.NOT_FOUND, "3D 场景资产不存在或不可用");
    }
}
