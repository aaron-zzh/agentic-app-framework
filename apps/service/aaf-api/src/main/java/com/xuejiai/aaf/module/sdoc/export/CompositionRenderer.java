package com.xuejiai.aaf.module.sdoc.export;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.framework.storage.UploadLimits;
import com.xuejiai.aaf.module.sdoc.job.SdocJobContext;
import com.xuejiai.aaf.module.sdoc.media.FfmpegCli;
import com.xuejiai.aaf.module.system.file.api.FileReference;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 把合成描述渲染成片（AAF-144 #14413）：逐段算缓存键，命中则下载缓存片段，未命中则 ffmpeg 合成并存为平台文件、记入 {@code
 * sdoc_render_cache}；再把画面 concat 流复制、音轨整片编码一次（见 {@link FfmpegCommands#assemble}）。
 *
 * <p>缓存键只看内容：编码版本、输出尺寸、帧数、数字人方框，以及背景、字幕、数字人段各输入文件的 SHA-256 与各段起止、偏移；与文档、页号、文件名无关，课程与单份演示可共用。
 * 缓存读写失败不影响导出：读不到的记录删掉按未命中重做，存不进的只记日志。
 */
@Slf4j
@Component
@RequiredArgsConstructor
class CompositionRenderer {

    /** 编码参数或滤镜图（{@link FfmpegCommands#page}）变化时升级，旧缓存随之失效。 */
    static final String ENCODING_VERSION = "1";

    private static final String VIDEO_MIME = "video/mp4";
    private static final String REF_TYPE = "sdoc_render_cache";

    /** 单段片段上限：一页通常几十秒，1080p 远小于此值。 */
    private static final UploadLimits SEGMENT_LIMITS =
            new UploadLimits(Set.of(VIDEO_MIME), 200L * 1024 * 1024);

    private final FfmpegCli ffmpeg;
    private final FileStoragePort fileStorage;
    private final RenderCacheStore cache;

    /** 命中与合成的段数。 */
    record Stats(int hit, int miss) {}

    /**
     * 渲染成片。
     *
     * @param composition 合成描述
     * @param dir 任务临时目录（输入文件已就位）
     * @param target 成片文件名
     * @param ownerId 缓存所有者（片段文件的上传者）
     * @param deadline ffmpeg 截止时间
     * @param context 任务上下文：进度与取消
     * @param progressBase 进度起点（已完成的步数）
     * @param progressTotal 进度总步数
     */
    Stats render(
            Composition composition,
            Path dir,
            String target,
            long ownerId,
            Instant deadline,
            SdocJobContext context,
            int progressBase,
            int progressTotal)
            throws IOException {
        var segments = composition.segments();
        var files = new ArrayList<String>();
        var audios = new ArrayList<FfmpegCommands.PageAudio>();
        var hit = 0;
        for (var i = 0; i < segments.size(); i++) {
            var segment = segments.get(i);
            var visual = segment.visual();
            context.progress(progressBase + i, progressTotal, "合成 " + segment.label());
            var key = cacheKey(visual, dir);
            var output = dir.resolve(visual.target());
            if (fromCache(ownerId, key, output)) {
                hit++;
            } else {
                ffmpeg.run(
                        FfmpegCommands.page(ffmpeg.executable(), visual),
                        dir,
                        deadline,
                        context::checkCancelled,
                        segment.label());
                store(ownerId, key, output);
            }
            files.add(visual.target());
            audios.add(
                    new FfmpegCommands.PageAudio(
                            segment.audio(), FfmpegCommands.frames(visual.durationMs())));
        }

        context.progress(progressBase + segments.size(), progressTotal, "拼接视频");
        Files.writeString(
                dir.resolve("list.txt"), FfmpegCommands.concatList(files), StandardCharsets.UTF_8);
        ffmpeg.run(
                FfmpegCommands.assemble(ffmpeg.executable(), "list.txt", audios, target),
                dir,
                deadline,
                context::checkCancelled,
                "拼接");
        return new Stats(hit, segments.size() - hit);
    }

    /**
     * 片段的缓存键：SHA-256 十六进制。
     *
     * <p>按固定顺序逐行写入：编码版本、输出尺寸、帧数、背景文件哈希、字幕文件哈希（没有时为 -）、数字人方框与每段（文件哈希、起止、偏移）。不含文件名与 {@code target}。
     */
    static String cacheKey(FfmpegCommands.PageSpec spec, Path dir) throws IOException {
        var text = new StringBuilder();
        text.append("v=").append(ENCODING_VERSION).append('\n');
        text.append("size=")
                .append(spec.output().width())
                .append('x')
                .append(spec.output().height())
                .append('\n');
        text.append("frames=").append(FfmpegCommands.frames(spec.durationMs())).append('\n');
        text.append("background=").append(sha256(dir.resolve(spec.background()))).append('\n');
        text.append("subtitles=")
                .append(spec.subtitles() == null ? "-" : sha256(dir.resolve(spec.subtitles())))
                .append('\n');
        var avatar = spec.avatar();
        if (avatar != null && spec.clips() != null && !spec.clips().isEmpty()) {
            text.append("avatar=")
                    .append(avatar.x())
                    .append(',')
                    .append(avatar.y())
                    .append(',')
                    .append(avatar.w())
                    .append(',')
                    .append(avatar.h())
                    .append('\n');
            for (var clip : spec.clips()) {
                text.append("clip=")
                        .append(sha256(dir.resolve(clip.file())))
                        .append(',')
                        .append(clip.startMs())
                        .append(',')
                        .append(clip.endMs())
                        .append(',')
                        .append(clip.offsetMs())
                        .append('\n');
            }
        }
        return HexFormat.of()
                .formatHex(digest().digest(text.toString().getBytes(StandardCharsets.UTF_8)));
    }

    /** 命中时把缓存片段写到 output；记录在但文件读不到时删掉记录并释放引用。 */
    private boolean fromCache(long ownerId, String key, Path output) {
        var entry = cache.find(ownerId, key).orElse(null);
        if (entry == null) {
            return false;
        }
        try (var in = fileStorage.openByKey(fileStorage.get(entry.fileId()).key())) {
            Files.copy(in, output, StandardCopyOption.REPLACE_EXISTING);
            return true;
        } catch (IOException | BusinessException unavailable) {
            log.warn("导出片段缓存不可用，重新合成 hash={}: {}", key, unavailable.getMessage());
            cache.delete(entry.id());
            try {
                fileStorage.release(entry.fileId(), reference(entry.id()));
            } catch (BusinessException ignored) {
                // 文件记录已不在，无引用可释放
            }
            return false;
        }
    }

    /** 合成好的片段存为平台文件并记入缓存；失败只记日志。 */
    private void store(long ownerId, String key, Path output) {
        try {
            var stored =
                    fileStorage.uploadFromBytes(
                            Files.readAllBytes(output),
                            "sdoc/render-cache/%s.mp4".formatted(key),
                            "导出片段-%s.mp4".formatted(key.substring(0, 12)),
                            VIDEO_MIME,
                            ownerId,
                            SEGMENT_LIMITS);
            var id = cache.insertIfAbsent(ownerId, key, stored.fileId());
            if (id.isPresent()) {
                fileStorage.retain(stored.fileId(), reference(id.get()));
            } else {
                // 并发导出已存过同一片段，这份多余
                fileStorage.requestDelete(stored.fileId());
            }
        } catch (IOException | BusinessException failure) {
            log.warn("导出片段存入缓存失败 hash={}: {}", key, failure.getMessage());
        }
    }

    private static FileReference reference(long cacheId) {
        return new FileReference(REF_TYPE, cacheId, "file_id", "SEGMENT");
    }

    private static String sha256(Path file) throws IOException {
        return HexFormat.of().formatHex(digest().digest(Files.readAllBytes(file)));
    }

    private static MessageDigest digest() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("JDK 缺少 SHA-256", impossible);
        }
    }
}
