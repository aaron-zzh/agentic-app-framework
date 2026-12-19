package com.xuejiai.aaf.autodev.project.vo;

import java.time.Instant;
import java.util.List;

import com.xuejiai.aaf.autodev.model.DevProject;

/** 开发项目。不含授权规则的内部内容。 */
public record ProjectVO(
        Long id,
        String name,
        String rootPath,
        String defaultBranch,
        String integrationBranch,
        List<String> verifyCommands,
        List<String> exclusiveFiles,
        int maxConcurrency,
        boolean autoStart,
        Instant createdAt,
        Instant updatedAt,
        int version) {

    public static ProjectVO from(DevProject project) {
        return new ProjectVO(
                project.id(),
                project.name(),
                project.rootPath(),
                project.defaultBranch(),
                project.integrationBranch(),
                project.verifyCommands(),
                project.exclusiveFiles(),
                project.maxConcurrency(),
                project.autoStart(),
                project.createdAt(),
                project.updatedAt(),
                project.version());
    }
}
