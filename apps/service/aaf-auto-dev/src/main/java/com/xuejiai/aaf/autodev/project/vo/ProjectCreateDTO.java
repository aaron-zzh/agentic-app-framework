package com.xuejiai.aaf.autodev.project.vo;

import java.util.List;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 新建开发项目请求。
 *
 * @param rootPath 项目根目录，必须是允许根目录内已存在的绝对路径；不要求是 git 仓库
 * @param defaultBranch 主分支名，缺省为 main
 * @param integrationBranch 集成分支名，缺省为 {@code aaf/dev-<项目名>}
 * @param maxConcurrency 并发上限，缺省为 2
 * @param autoStart 就绪任务是否自动启动，缺省为否
 */
public record ProjectCreateDTO(
        @NotBlank @Size(max = 100) String name,
        @NotBlank @Size(max = 500) String rootPath,
        @Size(max = 100) String defaultBranch,
        @Size(max = 100) String integrationBranch,
        @Size(max = 20) List<@NotBlank @Size(max = 500) String> verifyCommands,
        @Size(max = 50) List<@NotBlank @Size(max = 200) String> exclusiveFiles,
        @Min(1) @Max(8) Integer maxConcurrency,
        Boolean autoStart) {}
