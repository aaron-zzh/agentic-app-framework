package com.xuejiai.aaf.autodev.project;

import java.util.List;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import com.xuejiai.aaf.autodev.project.vo.ProjectCreateDTO;
import com.xuejiai.aaf.autodev.project.vo.ProjectUpdateDTO;
import com.xuejiai.aaf.autodev.project.vo.ProjectVO;
import com.xuejiai.aaf.common.model.Result;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** 开发项目接口，仅管理员可用，{@code aaf.autodev.enabled} 关闭时不注册。 */
@Tag(name = "开发项目")
@RestController
@RequestMapping("/api/autodev/projects")
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
@RequiredArgsConstructor
public class DevProjectController {

    private final DevProjectService projectService;

    @Operation(summary = "项目列表")
    @GetMapping
    public Result<List<ProjectVO>> list() {
        return Result.success(projectService.list());
    }

    @Operation(summary = "创建项目")
    @PostMapping
    public Result<ProjectVO> create(@Valid @RequestBody ProjectCreateDTO dto) {
        return Result.success(projectService.create(dto));
    }

    @Operation(summary = "项目详情")
    @GetMapping("/{id}")
    public Result<ProjectVO> get(@PathVariable long id) {
        return Result.success(projectService.get(id));
    }

    @Operation(summary = "更新项目设置")
    @PutMapping("/{id}")
    public Result<ProjectVO> update(
            @PathVariable long id, @Valid @RequestBody ProjectUpdateDTO dto) {
        return Result.success(projectService.update(id, dto));
    }

    @Operation(summary = "删除项目")
    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable long id) {
        projectService.delete(id);
        return Result.success();
    }
}
