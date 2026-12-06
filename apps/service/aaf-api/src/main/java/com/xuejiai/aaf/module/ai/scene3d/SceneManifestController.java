package com.xuejiai.aaf.module.ai.scene3d;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.model.Result;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** 3D 场景清单接口：返回部件、材质、动画等清单，供前端画布与部件面板使用。 */
@Tag(name = "3D 场景")
@RestController
@RequestMapping("/api/scene3d/scenes")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class SceneManifestController {

    private final SceneManifestRegistry registry;

    @Operation(summary = "获取 3D 场景清单")
    @GetMapping("/{sceneId}/manifest")
    public Result<SceneManifest> manifest(@PathVariable String sceneId) {
        return Result.success(
                registry.find(sceneId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.NOT_FOUND,
                                                "3D 场景不存在: " + sceneId)));
    }
}
