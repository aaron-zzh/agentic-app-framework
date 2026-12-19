package com.xuejiai.aaf.autodev.workspace;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * git 命令行执行器。
 *
 * <p>参数以数组传入，不经过 shell，不拼接字符串。输出为 stdout 与 stderr 合并后的文本；退出码非 0、超时、无法启动都抛 {@link
 * GitCommandException}。超时会连同子进程一起终止。
 */
final class GitCommand {

    /** 单次命令保留的输出上限，超出部分丢弃，避免异常大的输出占满内存。 */
    private static final int MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

    private static final int ERROR_SNIPPET_CHARS = 2000;

    private GitCommand() {}

    /** 在 {@code directory} 下执行 {@code git <args>}，返回去掉首尾空白的输出。 */
    static String run(Path directory, Duration timeout, String... args) {
        var command = new ArrayList<String>(args.length + 3);
        // 关闭路径转义，使含中文等字符的文件名按原样输出
        command.addAll(List.of("git", "-c", "core.quotepath=false"));
        command.addAll(List.of(args));
        var builder =
                new ProcessBuilder(command).directory(directory.toFile()).redirectErrorStream(true);
        // 禁止 git 在凭据等场景下等待终端输入
        builder.environment().put("GIT_TERMINAL_PROMPT", "0");
        Process process;
        try {
            process = builder.start();
        } catch (IOException e) {
            throw new GitCommandException("无法启动 git：" + e.getMessage(), -1, "");
        }
        var output = new ByteArrayOutputStream();
        var reader = Thread.ofVirtual().start(() -> drain(process.getInputStream(), output));
        try {
            if (!process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS)) {
                terminate(process);
                throw new GitCommandException(
                        "git 命令超时（%d 秒）：%s".formatted(timeout.toSeconds(), describe(args)),
                        -1,
                        text(output));
            }
            reader.join();
        } catch (InterruptedException e) {
            terminate(process);
            Thread.currentThread().interrupt();
            throw new GitCommandException("git 命令被中断：" + describe(args), -1, text(output));
        }
        var result = text(output);
        if (process.exitValue() != 0) {
            throw new GitCommandException(
                    "git 命令失败（退出码 %d）：%s\n%s"
                            .formatted(process.exitValue(), describe(args), snippet(result)),
                    process.exitValue(),
                    result);
        }
        return result.strip();
    }

    private static void drain(InputStream in, ByteArrayOutputStream out) {
        var buffer = new byte[8192];
        try (in) {
            int read;
            while ((read = in.read(buffer)) != -1) {
                if (out.size() < MAX_OUTPUT_BYTES) {
                    out.write(buffer, 0, Math.min(read, MAX_OUTPUT_BYTES - out.size()));
                }
            }
        } catch (IOException e) {
            // 进程被终止时流会关闭，读取到此为止
        }
    }

    private static void terminate(Process process) {
        process.descendants().forEach(ProcessHandle::destroyForcibly);
        process.destroyForcibly();
    }

    private static String text(ByteArrayOutputStream output) {
        return output.toString(StandardCharsets.UTF_8);
    }

    private static String describe(String[] args) {
        return "git " + String.join(" ", args);
    }

    private static String snippet(String output) {
        var text = output.strip();
        return text.length() <= ERROR_SNIPPET_CHARS
                ? text
                : text.substring(0, ERROR_SNIPPET_CHARS) + "…";
    }
}
