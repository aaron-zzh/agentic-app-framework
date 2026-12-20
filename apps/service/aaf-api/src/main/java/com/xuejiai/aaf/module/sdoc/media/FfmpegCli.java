package com.xuejiai.aaf.module.sdoc.media;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

import lombok.extern.slf4j.Slf4j;

/**
 * 调用系统 ffmpeg（AAF-144 #14407）：导出讲解视频合成片段，数字人生成解出视频音轨对齐口型（见 AvatarSync）；放在 media 包，export 依赖
 * media、不反向。可执行文件取配置 {@code aaf.sdoc.export.ffmpeg}（默认 {@code ffmpeg}，即 PATH 中的命令）。
 *
 * <p>用 {@link ProcessBuilder} 直接传参（不经 shell）；输出重定向到临时目录中的日志文件，失败时把最后 20 行写入服务日志，给用户的说明只用中文概述。等待期间每
 * 2 秒检查一次取消与截止时间，取消或超时即强制结束进程。启动时不检测，提交任务时调用 {@link #requireAvailable()}。
 */
@Slf4j
@Component
public class FfmpegCli {

    static final String NOT_INSTALLED = "服务器未安装 ffmpeg";
    private static final long CHECK_TIMEOUT_SECONDS = 10;
    private static final long POLL_SECONDS = 2;
    private static final int TAIL_LINES = 20;
    private static final java.time.Duration DECODE_TIMEOUT = java.time.Duration.ofMinutes(2);

    private final String executable;
    private final AtomicInteger sequence = new AtomicInteger();
    private volatile boolean available;

    public FfmpegCli(@Value("${aaf.sdoc.export.ffmpeg:ffmpeg}") String executable) {
        this.executable = executable == null || executable.isBlank() ? "ffmpeg" : executable.trim();
    }

    /** 可执行文件（命令名或路径）。 */
    public String executable() {
        return executable;
    }

    /**
     * 检测 ffmpeg 可用（{@code ffmpeg -version} 正常退出）；成功一次后不再检测。
     *
     * @throws BusinessException 找不到或无法运行
     */
    public void requireAvailable() {
        if (available) {
            return;
        }
        try {
            var process =
                    new ProcessBuilder(List.of(executable, "-hide_banner", "-version"))
                            .redirectErrorStream(true)
                            .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                            .start();
            if (!process.waitFor(CHECK_TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, NOT_INSTALLED);
            }
            if (process.exitValue() != 0) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, NOT_INSTALLED);
            }
            available = true;
        } catch (IOException missing) {
            log.warn("ffmpeg 不可用 path={}: {}", executable, missing.getMessage());
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, NOT_INSTALLED);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, NOT_INSTALLED);
        }
    }

    /**
     * 在工作目录中运行一条命令，等到结束。
     *
     * @param command 完整命令（首项为可执行文件）
     * @param workDir 工作目录（任务临时目录）
     * @param deadline 截止时间，超过即强制结束并报超时
     * @param checkCancelled 取消检查，已取消时抛出异常（进程随之结束）
     * @param what 步骤说明，如「第 3 页」，用于失败说明与日志
     * @throws BusinessException 无法启动、超时或非零退出
     */
    public void run(
            List<String> command,
            Path workDir,
            Instant deadline,
            Runnable checkCancelled,
            String what) {
        var logFile = workDir.resolve("ffmpeg-%03d.log".formatted(sequence.incrementAndGet()));
        Process process;
        try {
            process =
                    new ProcessBuilder(command)
                            .directory(workDir.toFile())
                            .redirectErrorStream(true)
                            .redirectOutput(logFile.toFile())
                            .start();
        } catch (IOException missing) {
            log.warn("ffmpeg 无法启动 path={}: {}", executable, missing.getMessage());
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, NOT_INSTALLED);
        }
        try {
            while (!process.waitFor(POLL_SECONDS, TimeUnit.SECONDS)) {
                if (Instant.now().isAfter(deadline)) {
                    process.destroyForcibly();
                    throw new BusinessException(
                            GlobalErrorCode.BAD_REQUEST, "导出超时（超过 30 分钟），请减少页数或降低分辨率后重试");
                }
                checkCancelled.run();
            }
        } catch (InterruptedException interrupted) {
            process.destroyForcibly();
            Thread.currentThread().interrupt();
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "导出被中断，请重试");
        } catch (RuntimeException stop) {
            process.destroyForcibly();
            throw stop;
        }
        var exit = process.exitValue();
        if (exit != 0) {
            log.warn("ffmpeg 失败 步骤={} exit={} 输出末尾：\n{}", what, exit, tail(logFile));
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "视频合成失败（" + what + "），请稍后重试；多次失败请联系管理员");
        }
    }

    /**
     * 解出媒体文件的音轨为 16 kHz 单声道 16 位 PCM（数字人口型对齐用，见 AvatarSync）。在独立临时目录中运行，结束即删除。
     *
     * @param media 媒体文件字节（如 MP4）
     * @param checkCancelled 取消检查
     * @return PCM 字节
     * @throws BusinessException 未安装、超时或解码失败
     */
    public byte[] decodePcm(byte[] media, Runnable checkCancelled) {
        Path dir = null;
        try {
            dir = Files.createTempDirectory("aaf-sdoc-pcm-");
            Files.write(dir.resolve("in.mp4"), media);
            run(
                    List.of(
                            executable,
                            "-hide_banner",
                            "-nostdin",
                            "-loglevel",
                            "warning",
                            "-y",
                            "-i",
                            "in.mp4",
                            "-vn",
                            "-ac",
                            "1",
                            "-ar",
                            String.valueOf(WavAudio.SAMPLE_RATE),
                            "-f",
                            "s16le",
                            "out.pcm"),
                    dir,
                    Instant.now().plus(DECODE_TIMEOUT),
                    checkCancelled,
                    "解出音轨");
            return Files.readAllBytes(dir.resolve("out.pcm"));
        } catch (IOException failure) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "解出音轨失败：" + failure.getMessage());
        } finally {
            deleteQuietly(dir);
        }
    }

    private static void deleteQuietly(Path dir) {
        if (dir == null) {
            return;
        }
        try (var files = Files.list(dir)) {
            for (var file : files.toList()) {
                Files.deleteIfExists(file);
            }
            Files.deleteIfExists(dir);
        } catch (IOException ignored) {
            // 临时文件残留不影响结果
        }
    }

    /** 日志文件最后 20 行。 */
    static String tail(Path logFile) {
        try {
            var lines = Files.readAllLines(logFile, StandardCharsets.UTF_8);
            return String.join(
                    "\n", lines.subList(Math.max(0, lines.size() - TAIL_LINES), lines.size()));
        } catch (IOException | RuntimeException unreadable) {
            return "（无法读取 ffmpeg 输出）";
        }
    }
}
