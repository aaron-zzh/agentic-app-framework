package com.xuejiai.aaf.autodev.acp.transport;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import lombok.extern.slf4j.Slf4j;

/**
 * 一个 ACP agent 进程及其 JSON-RPC 连接。
 *
 * <p>标准输出是协议通道，标准错误只写日志。终止时连同后代进程一起结束：kiro-cli 会拉起 MCP 服务等子进程，只结束根进程会留下它们。
 */
@Slf4j
public final class AcpProcess implements AutoCloseable {

    /** 默认启动命令：kiro-cli 的 V3 ACP 服务。 */
    public static final List<String> KIRO_COMMAND = List.of("kiro-cli", "acp", "--agent-engine=v3");

    private static final Duration GRACE = Duration.ofSeconds(5);

    private final Process process;
    private final JsonRpcConnection connection;

    private AcpProcess(Process process, JsonRpcConnection connection) {
        this.process = process;
        this.connection = connection;
    }

    /**
     * 启动进程并开始读取。
     *
     * @param command 启动命令
     * @param cwd 进程工作目录
     * @param environment 额外环境变量，可为空
     * @param handler 对端主动消息的处理器，在开始读取前已注册
     * @param requestTimeout 请求默认超时
     */
    public static AcpProcess start(
            List<String> command,
            Path cwd,
            Map<String, String> environment,
            JsonRpcHandler handler,
            Duration requestTimeout)
            throws IOException {
        var builder = new ProcessBuilder(command);
        builder.directory(cwd.toFile());
        if (environment != null) {
            builder.environment().putAll(environment);
        }
        var process = builder.start();
        var connection =
                new JsonRpcConnection(
                        process.getInputStream(),
                        process.getOutputStream(),
                        handler,
                        requestTimeout);
        var acp = new AcpProcess(process, connection);
        acp.drainErrorStream();
        // 进程退出时关闭连接，使等待中的请求立即失败
        process.onExit().thenRun(connection::close);
        connection.start();
        return acp;
    }

    public JsonRpcConnection connection() {
        return connection;
    }

    public long pid() {
        return process.pid();
    }

    public boolean isAlive() {
        return process.isAlive();
    }

    /** 进程退出后完成，值为退出码。 */
    public CompletableFuture<Integer> onExit() {
        return process.onExit().thenApply(Process::exitValue);
    }

    /** 终止进程及其后代进程。先请求正常结束，超过宽限时间再强制结束。 */
    @Override
    public void close() {
        connection.close();
        var handle = process.toHandle();
        // 先取后代快照：根进程结束后，后代的父进程关系可能失效，就查不到了
        var descendants = handle.descendants().toList();
        descendants.forEach(ProcessHandle::destroy);
        handle.destroy();
        try {
            if (!process.waitFor(GRACE.toMillis(), TimeUnit.MILLISECONDS)) {
                descendants.forEach(ProcessHandle::destroyForcibly);
                handle.destroyForcibly();
                process.waitFor(GRACE.toMillis(), TimeUnit.MILLISECONDS);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            descendants.forEach(ProcessHandle::destroyForcibly);
            handle.destroyForcibly();
        }
    }

    private void drainErrorStream() {
        Thread.ofVirtual()
                .name("acp-stderr-" + process.pid())
                .start(
                        () -> {
                            try (var reader =
                                    new BufferedReader(
                                            new InputStreamReader(
                                                    process.getErrorStream(),
                                                    StandardCharsets.UTF_8))) {
                                String line;
                                while ((line = reader.readLine()) != null) {
                                    log.debug("[acp:{}] {}", process.pid(), line);
                                }
                            } catch (IOException ignored) {
                                // 进程结束时标准错误关闭，属于正常情况
                            }
                        });
    }
}
