package com.xuejiai.aaf.autodev.project;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.List;
import java.util.Objects;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.autodev.config.AutodevProperties;
import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 项目路径校验。
 *
 * <p>输入必须是已存在的绝对目录；经 {@link Path#toRealPath} 解析符号链接后，必须落在 {@code aaf.autodev.allowed-roots}
 * 的某个根目录之内， 因此符号链接无法把路径带出允许范围。项目不要求是 git 仓库。
 */
@Slf4j
@Component
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class ProjectPathGuard {

    private final AutodevProperties properties;

    /** 校验并返回规范化后的真实路径，用作项目根目录。不通过时抛 {@link BusinessException}。 */
    public String resolve(String rawPath) {
        var roots = realRoots();
        if (roots.isEmpty()) {
            throw badRequest("未配置允许的根目录（aaf.autodev.allowed-roots），无法创建项目");
        }
        var input = parse(rawPath);
        Path real;
        try {
            real = input.toRealPath();
        } catch (IOException e) {
            throw badRequest("目录不存在或无法访问：" + rawPath);
        }
        if (!Files.isDirectory(real)) {
            throw badRequest("路径不是目录：" + rawPath);
        }
        if (roots.stream().noneMatch(real::startsWith)) {
            throw badRequest("路径不在允许的根目录内：" + real);
        }
        return real.toString();
    }

    private static Path parse(String rawPath) {
        if (rawPath == null || rawPath.isBlank()) {
            throw badRequest("项目路径不能为空");
        }
        Path path;
        try {
            path = Path.of(rawPath.trim());
        } catch (InvalidPathException e) {
            throw badRequest("项目路径格式非法：" + rawPath);
        }
        if (!path.isAbsolute()) {
            throw badRequest("项目路径必须是绝对路径：" + rawPath);
        }
        return path;
    }

    /** 允许的根目录同样解析为真实路径，无法解析（不存在）的根目录跳过并告警。 */
    private List<Path> realRoots() {
        return properties.allowedRoots().stream()
                .map(this::realRootOrNull)
                .filter(Objects::nonNull)
                .toList();
    }

    private Path realRootOrNull(Path root) {
        try {
            return root.toRealPath();
        } catch (IOException e) {
            log.warn("允许的根目录不可用，已忽略：{}", root);
            return null;
        }
    }

    private static BusinessException badRequest(String message) {
        return new BusinessException(GlobalErrorCode.BAD_REQUEST, message);
    }
}
