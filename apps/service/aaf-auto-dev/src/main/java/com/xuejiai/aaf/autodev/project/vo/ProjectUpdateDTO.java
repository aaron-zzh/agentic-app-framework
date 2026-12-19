package com.xuejiai.aaf.autodev.project.vo;

import java.util.List;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 更新开发项目设置请求，整体替换可编辑字段。项目根目录创建后不可改。
 *
 * @param version 读取时的版本号，与库中不一致说明项目已被他人修改
 */
public record ProjectUpdateDTO(
        @NotBlank @Size(max = 100) String name,
        @NotBlank @Size(max = 100) String defaultBranch,
        @NotBlank @Size(max = 100) String integrationBranch,
        @Size(max = 20) List<@NotBlank @Size(max = 500) String> verifyCommands,
        @Size(max = 50) List<@NotBlank @Size(max = 200) String> exclusiveFiles,
        @Min(1) @Max(8) int maxConcurrency,
        boolean autoStart,
        int version) {}
