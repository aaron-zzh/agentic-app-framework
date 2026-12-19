package com.xuejiai.aaf.autodev.verify;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.stereotype.Service;

import lombok.extern.slf4j.Slf4j;

/**
 * 在任务工作目录里依次运行项目配置的验证命令，任何一条失败即停止。
 *
 * <p>命令来自项目设置，不取自 kiro-cli 的输出。通过系统 shell 执行，所以项目里的命令可以写管道和 {@code &&}。
 */
@Slf4j
@Service
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
public class DevVerifyService {

    /** 单条命令的超时。构建与测试可能较久。 */
    private static final Duration COMMAND_TIMEOUT = Duration.ofMinutes(10);

    /** 每条命令保留输出的末尾字符数，错误信息通常在末尾。 */
    private static final int OUTPUT_TAIL_CHARS = 4000;

    /** 读取输出的内存上限，超出部分丢弃。 */
    private static final int MAX_CAPTURE_BYTES = 8 * 1024 * 1024;

    private static final boolean WINDOWS =
            System.getProperty("os.name", "").toLowerCase().contains("win");

    /**
     * 一条命令的执行结果。
     *
     * @param exitCode 退出码；超时或无法启动时为 -1
     * @param output 输出末尾
     */
    public record Step(
            String command, int exitCode, boolean timedOut, String output, long durationMillis) {

        public boolean passed() {
            return exitCode == 0 && !timedOut;
        }
    }

    /**
     * 验证结果。
     *
     * @param steps 已执行的命令，失败后的命令不会执行
     */
    public record Result(boolean passed, List<Step> steps) {

        /** 第一条失败的命令，全部通过时为空。 */
        public String failedCommand() {
            return steps.stream()
                    .filter(step -> !step.passed())
                    .map(Step::command)
                    .findFirst()
                    .orElse(null);
        }
    }

    public Result run(Path directory, List<String> commands) {
        var steps = new ArrayList<Step>();
        for (var command : commands) {
            var step = runOne(directory, command);
            steps.add(step);
            if (!step.passed()) {
                return new Result(false, List.copyOf(steps));
            }
        }
        return new Result(true, List.copyOf(steps));
    }

    private Step runOne(Path directory, String command) {
        var started = System.nanoTime();
        var builder =
                new ProcessBuilder(shell(command))
                        .directory(directory.toFile())
                        .redirectErrorStream(true);
        Process process;
        try {
            process = builder.start();
        } catch (IOException e) {
            return new Step(command, -1, false, "无法启动命令：" + e.getMessage(), elapsed(started));
        }
        var output = new ByteArrayOutputStream();
        var reader = Thread.ofVirtual().start(() -> drain(process.getInputStream(), output));
        try {
            var finished = process.waitFor(COMMAND_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS);
            if (!finished) {
                terminate(process);
            }
            reader.join();
            return new Step(
                    command,
                    finished ? process.exitValue() : -1,
                    !finished,
                    tail(output),
                    elapsed(started));
        } catch (InterruptedException e) {
            terminate(process);
            Thread.currentThread().interrupt();
            return new Step(command, -1, false, "验证被中断", elapsed(started));
        }
    }

    private static List<String> shell(String command) {
        return WINDOWS ? List.of("cmd", "/c", command) : List.of("sh", "-c", command);
    }

    private static void drain(InputStream in, ByteArrayOutputStream out) {
        var buffer = new byte[8192];
        try (in) {
            int read;
            while ((read = in.read(buffer)) != -1) {
                if (out.size() < MAX_CAPTURE_BYTES) {
                    out.write(buffer, 0, Math.min(read, MAX_CAPTURE_BYTES - out.size()));
                }
            }
        } catch (IOException e) {
            // 进程被终止时流会关闭
        }
    }

    private static void terminate(Process process) {
        process.descendants().forEach(ProcessHandle::destroyForcibly);
        process.destroyForcibly();
    }

    private static String tail(ByteArrayOutputStream output) {
        var text = output.toString(StandardCharsets.UTF_8).strip();
        return text.length() <= OUTPUT_TAIL_CHARS
                ? text
                : "…" + text.substring(text.length() - OUTPUT_TAIL_CHARS);
    }

    private static long elapsed(long startedNanos) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
    }
}
