package com.xuejiai.aaf.autodev.model;

import java.time.Instant;
import java.util.List;

/**
 * 开发项目：本机上的一个代码目录。
 *
 * @param rootPath 项目根目录，规范化后唯一
 * @param integrationBranch 集成分支名，任务分支按顺序合并到这里
 * @param verifyCommands 验证命令，按顺序执行
 * @param exclusiveFiles 独占文件模式，两个任务都命中同一模式即冲突
 * @param autoStart 草稿任务是否自动变为就绪
 * @param permissionRules 授权规则的项目级补充，JSON 文本
 */
public record DevProject(
        Long id,
        String name,
        String rootPath,
        String defaultBranch,
        String integrationBranch,
        List<String> verifyCommands,
        List<String> exclusiveFiles,
        int maxConcurrency,
        boolean autoStart,
        String permissionRules,
        Instant createdAt,
        Instant updatedAt,
        int version) {}
