package com.xuejiai.aaf.autodev.scope;

import java.nio.file.FileSystems;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.regex.PatternSyntaxException;

/**
 * 任务的写入范围：相对于工作目录的 glob 模式。用于运行中的授权判定，也用于会话结束后校验实际改动。
 *
 * <p>模式不得是绝对路径或含 {@code ..}，以保证范围始终限定在工作目录之内。
 */
public final class WriteScope {

    private static final int MAX_PATTERN_LENGTH = 300;
    private static final Pattern DRIVE_PREFIX = Pattern.compile("^[A-Za-z]:.*");

    private WriteScope() {}

    /** 模式不合法时返回原因，合法时为空。 */
    public static Optional<String> invalidReason(String pattern) {
        if (pattern == null || pattern.isBlank()) {
            return Optional.of("写入范围不能为空白");
        }
        if (pattern.length() > MAX_PATTERN_LENGTH) {
            return Optional.of("写入范围过长：" + pattern);
        }
        var normalized = pattern.replace('\\', '/');
        if (normalized.startsWith("/") || DRIVE_PREFIX.matcher(normalized).matches()) {
            return Optional.of("写入范围必须是相对路径：" + pattern);
        }
        for (var segment : normalized.split("/")) {
            if (segment.equals("..")) {
                return Optional.of("写入范围不得包含 ..：" + pattern);
            }
        }
        try {
            FileSystems.getDefault().getPathMatcher("glob:" + pattern);
        } catch (PatternSyntaxException e) {
            return Optional.of("写入范围的 glob 语法有误：" + pattern);
        }
        return Optional.empty();
    }

    /** 相对路径是否落在任一模式之内。写不对的模式视为不匹配。 */
    public static boolean matches(List<String> patterns, Path relative) {
        var fileSystem = FileSystems.getDefault();
        for (var pattern : patterns) {
            try {
                if (fileSystem.getPathMatcher("glob:" + pattern).matches(relative)) {
                    return true;
                }
            } catch (PatternSyntaxException e) {
                // 不合法的模式不会匹配任何路径，宁可判为越界
            }
        }
        return false;
    }

    /** 不在写入范围内的文件，保持传入顺序。路径无法解析的也算越界。 */
    public static List<String> outside(List<String> patterns, List<String> files) {
        return files.stream().filter(file -> !contains(patterns, file)).toList();
    }

    private static boolean contains(List<String> patterns, String file) {
        try {
            return matches(patterns, Path.of(file));
        } catch (InvalidPathException e) {
            return false;
        }
    }
}
