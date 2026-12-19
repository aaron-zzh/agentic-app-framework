package com.xuejiai.aaf.autodev.session;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

import com.xuejiai.aaf.autodev.acp.client.AcpPermissionRequest;
import com.xuejiai.aaf.autodev.scope.WriteScope;

/**
 * 授权请求的规则判定，对应功能设计的三级规则：自动放行、需要确认、直接拒绝。
 *
 * <p>纯函数，只读文件系统以解析路径，不访问数据库。路径先解析符号链接再判断，链接无法把路径带出工作目录。不认识的情况一律不自动放行。
 */
final class PermissionPolicy {

    /** 判定动作。 */
    enum Action {
        ALLOW,
        ASK,
        DENY
    }

    /**
     * 判定结果。
     *
     * @param reason 原因，写入事件供人查看
     */
    record Verdict(Action action, String reason) {

        static Verdict allow(String reason) {
            return new Verdict(Action.ALLOW, reason);
        }

        static Verdict ask(String reason) {
            return new Verdict(Action.ASK, reason);
        }

        static Verdict deny(String reason) {
            return new Verdict(Action.DENY, reason);
        }
    }

    /** 会被直接拒绝的 shell 命令：推送远程、递归删除目录。 */
    private static final List<Pattern> DENIED_COMMANDS =
            List.of(
                    Pattern.compile("\\bgit\\s+push\\b", Pattern.CASE_INSENSITIVE),
                    Pattern.compile("\\brm\\s+-[a-z]*r", Pattern.CASE_INSENSITIVE),
                    Pattern.compile("\\brm\\b.*--recursive", Pattern.CASE_INSENSITIVE),
                    Pattern.compile("\\bremove-item\\b.*-recurse", Pattern.CASE_INSENSITIVE),
                    Pattern.compile("\\b(rmdir|rd)\\b.*\\s/s\\b", Pattern.CASE_INSENSITIVE),
                    Pattern.compile("\\bdel\\b.*\\s/s\\b", Pattern.CASE_INSENSITIVE));

    private PermissionPolicy() {}

    static Verdict evaluate(TaskContext context, AcpPermissionRequest request) {
        return switch (request.kind()) {
            case FS_READ -> fsRead(context, request.resource());
            case FS_WRITE -> fsWrite(context, request.resource());
            case SHELL -> shell(context, request.resource());
            case MCP -> mcp(context, request.resource());
            case TURN_APPROVAL -> turnApproval(context, request.files());
        };
    }

    private static Verdict fsRead(TaskContext context, String resource) {
        var location = locate(context, resource);
        if (location.isEmpty()) {
            return Verdict.deny("路径无法解析，或在工作目录之外");
        }
        if (isSensitive(location.get())) {
            return Verdict.deny("敏感位置");
        }
        return Verdict.allow("读取工作目录内的文件");
    }

    private static Verdict fsWrite(TaskContext context, String resource) {
        if (context.readOnly()) {
            return Verdict.deny("只读任务不允许写入");
        }
        var location = locate(context, resource);
        if (location.isEmpty()) {
            return Verdict.deny("路径无法解析，或在工作目录之外");
        }
        if (isSensitive(location.get())) {
            return Verdict.deny("敏感位置");
        }
        return inScope(context, location.get()) ? Verdict.allow("写入范围内") : Verdict.ask("超出写入范围");
    }

    private static Verdict shell(TaskContext context, String command) {
        if (command == null || command.isBlank()) {
            return Verdict.ask("命令为空，无法判定");
        }
        var text = command.strip();
        if (DENIED_COMMANDS.stream().anyMatch(pattern -> pattern.matcher(text).find())) {
            return Verdict.deny("禁止的命令");
        }
        // 只认与验证命令完全一致的文本，不做前缀匹配，避免拼接其他命令绕过
        if (context.verifyCommands().stream().anyMatch(text::equals)) {
            return Verdict.allow("项目配置的验证命令");
        }
        return Verdict.ask("未登记的命令");
    }

    private static Verdict mcp(TaskContext context, String resource) {
        if (resource == null) {
            return Verdict.ask("工具无法识别");
        }
        var slash = resource.indexOf('/');
        var server = slash < 0 ? resource : resource.substring(0, slash);
        return context.trustedMcpServers().contains(server)
                ? Verdict.allow("本模块提供的任务工具")
                : Verdict.ask("未登记的 MCP 服务：" + server);
    }

    private static Verdict turnApproval(TaskContext context, List<String> files) {
        if (files.isEmpty()) {
            return Verdict.allow("本轮没有文件改动");
        }
        if (context.readOnly()) {
            return Verdict.deny("只读任务不允许改动文件");
        }
        for (var file : files) {
            var location = locate(context, file);
            if (location.isEmpty() || isSensitive(location.get())) {
                return Verdict.deny("改动包含工作目录之外或敏感位置的文件：" + file);
            }
            if (!inScope(context, location.get())) {
                return Verdict.deny("改动超出写入范围：" + file);
            }
        }
        return Verdict.allow("全部改动在写入范围内");
    }

    /** 把请求里的路径解析为相对于工作目录的路径。相对路径按工作目录解析，符号链接先解析再判断；不在工作目录内、无法解析时返回空。 */
    private static Optional<Path> locate(TaskContext context, String raw) {
        if (raw == null || raw.isBlank()) {
            return Optional.empty();
        }
        try {
            var workspace = context.workspace().toRealPath();
            var resolved = realPathAllowingMissing(workspace.resolve(raw).normalize());
            return resolved.startsWith(workspace)
                    ? Optional.of(workspace.relativize(resolved))
                    : Optional.empty();
        } catch (IOException | InvalidPathException e) {
            return Optional.empty();
        }
    }

    /** 路径可能是尚不存在的新文件：对最近的已存在祖先解析符号链接，再接上剩余部分。 */
    private static Path realPathAllowingMissing(Path path) throws IOException {
        var existing = path;
        var missing = new ArrayDeque<Path>();
        while (existing != null && !Files.exists(existing)) {
            missing.push(existing.getFileName());
            existing = existing.getParent();
        }
        if (existing == null) {
            throw new IOException("路径没有可解析的祖先：" + path);
        }
        var real = existing.toRealPath();
        for (var name : missing) {
            real = real.resolve(name);
        }
        return real;
    }

    private static boolean isSensitive(Path relative) {
        for (var segment : relative) {
            var name = segment.toString().toLowerCase();
            if (name.equals(".env")
                    || name.startsWith(".env.")
                    || name.equals(".git")
                    || name.equals(".ssh")
                    || name.equals(".npmrc")
                    || name.endsWith(".pem")
                    || name.endsWith(".key")
                    || name.startsWith("id_rsa")
                    || name.startsWith("id_ed25519")) {
                return true;
            }
        }
        return false;
    }

    private static boolean inScope(TaskContext context, Path relative) {
        return WriteScope.matches(context.writeScope(), relative);
    }
}
