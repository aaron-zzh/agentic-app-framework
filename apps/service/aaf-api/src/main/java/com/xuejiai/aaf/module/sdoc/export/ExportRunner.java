package com.xuejiai.aaf.module.sdoc.export;

import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import javax.imageio.ImageIO;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.document.DocHeadRow;
import com.xuejiai.aaf.framework.engine.document.DocStore;
import com.xuejiai.aaf.framework.storage.UploadLimits;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocService;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Frame;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;
import com.xuejiai.aaf.module.sdoc.job.SdocJobContext;
import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobOutcome;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRunner;
import com.xuejiai.aaf.module.sdoc.media.FfmpegCli;
import com.xuejiai.aaf.module.sdoc.media.PresentationPages;
import com.xuejiai.aaf.module.sdoc.media.SdocAssets;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 导出讲解视频执行器（{@link SdocJobKind#EXPORT}，AAF-144 #14407）。
 *
 * <p>读当前快照（记下版本号）→ 逐页：{@link SlideRenderer} 画背景静图、取整页配音 WAV（没有时按估算时长静音）、取未过期的数字人段视频、按 {@code cues}
 * 生成本页 ASS，展开成合成描述（{@link Composition}，每页一段）→ {@link CompositionRenderer} 逐页走片段缓存合成、拼接为 MP4 →
 * 上传为平台文件（所有者为任务所有者）。 不烧录字幕时另输出整片 SRT。报告的 {@code cache} 记命中与合成的页数。
 *
 * <p>页时长（AAF-145）：有配音时取整页音频时长与「末句终点 + 页尾停顿」的较大者（页尾停顿为末句 {@code pauseMs}，默认 {@value
 * #DEFAULT_TAIL_PAUSE_MS} 毫秒，不在 WAV 中）；配音待更新（{@code audioStale}）的页仍用现有音频导出并记入报告。
 *
 * <p>数字人：输入 avatar 为 true 时，仅对配音为真实音频、数字人未过期（{@code stale != true} 且 audioHash
 * 与配音一致）且有段的页叠加；其余页跳过叠加并记入报告，不报错。 位置大小取分页视图 {@code tracks} 中 avatar 节点的 frame（圆形，取居中正方形）。
 *
 * <p>素材经 SdocAssets 读取：平台文件的上传者须为任务所有者或文档所有者（防止在文档里写入他人文件 id 导出他人文件），外部地址与静态资源只读白名单域名；读不到的跳过并记入报告。
 *
 * <p>临时目录 {@code Files.createTempDirectory} 在结束（成功、失败、取消）时删除；ffmpeg 总时限 30 分钟。结果已有 fileId
 * 时直接返回（幂等）。
 *
 * <p>结果：{@code fileId, url, durationMs, versionNo, pages: [{index, startMs}],
 * subtitleFileId?}；{@code pages} 为每页在成片中的起点（AAF-148，整帧换算，见 {@link Timeline}）。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ExportRunner implements SdocJobRunner {

    private static final String VIDEO_MIME = "video/mp4";
    private static final String SRT_MIME = "text/plain";

    /** 导出视频走独立上限，不放宽用户上传的默认限制；整片仍在内存上传，上限不宜过大。 */
    private static final UploadLimits VIDEO_LIMITS =
            new UploadLimits(Set.of(VIDEO_MIME), 500L * 1024 * 1024);

    private static final UploadLimits SRT_LIMITS =
            new UploadLimits(Set.of(SRT_MIME), 10L * 1024 * 1024);

    private static final Duration TIME_LIMIT = Duration.ofMinutes(30);

    /** 无配音页估算：每字 250 毫秒，至少 3 秒。 */
    private static final long MS_PER_CHAR = 250;

    private static final long MIN_SILENT_MS = 3000;
    private static final long MIN_PAGE_MS = 1000;

    /** 页尾停顿默认值（AAF-145，12-20）：末句未设 pauseMs 时。 */
    static final long DEFAULT_TAIL_PAUSE_MS = 500;

    private static final String NOT_FOUND = "演示不存在或已被删除";

    private final DocStore docStore;
    private final SdocDocService docService;
    private final FileStoragePort fileStorage;
    private final FfmpegCli ffmpeg;
    private final SdocAssets assets;
    private final CompositionRenderer compositionRenderer;

    @Override
    public String kind() {
        return SdocJobKind.EXPORT;
    }

    /** 读取时的快照与版本。 */
    private record Loaded(DocHeadRow head, Map<String, Object> snapshot) {}

    /** 报告收集。 */
    private static final class Report {
        final List<String> warnings = new ArrayList<>();
        final List<Map<String, Object>> silentPages = new ArrayList<>();
        final List<Map<String, Object>> avatarMissing = new ArrayList<>();
        final List<Map<String, Object>> skipped = new ArrayList<>();
        final Map<String, Object> cache = new LinkedHashMap<>();

        Map<String, Object> toMap() {
            var map = new LinkedHashMap<String, Object>();
            map.put("warnings", warnings);
            map.put("silentPages", silentPages);
            map.put("avatarMissing", avatarMissing);
            map.put("skipped", skipped);
            map.put("cache", cache);
            return map;
        }
    }

    /**
     * 成片时间轴（AAF-148 #14801）：各页按整帧拼接，页起点为此前各页帧数之和换算的毫秒（与字幕偏移同源），写入结果 {@code pages: [{index,
     * startMs}]}。
     */
    static final class Timeline {
        private long frames;
        private long offsetMs;
        private final List<Map<String, Object>> pages = new ArrayList<>();

        /** 记一页的起点（当前偏移）。 */
        void begin(int index) {
            var page = new LinkedHashMap<String, Object>();
            page.put("index", index);
            page.put("startMs", offsetMs);
            pages.add(page);
        }

        /** 本页排完：按整帧累加。 */
        void advance(long durationMs) {
            frames += FfmpegCommands.frames(durationMs);
            offsetMs = Math.round(frames * 1000.0 / FfmpegCommands.FPS);
        }

        /** 已排好画面的时长（毫秒，整帧换算）。 */
        long offsetMs() {
            return offsetMs;
        }

        List<Map<String, Object>> pages() {
            return pages;
        }
    }

    @Override
    public SdocJobOutcome run(SdocJobContext context) {
        var job = context.job();
        var previous = context.result();
        if (previous.get("fileId") != null) {
            return new SdocJobOutcome(job.targetDocId(), previous, job.report());
        }
        var input = context.input();
        var burn = !Boolean.FALSE.equals(input.get("burnSubtitles"));
        var withAvatar = !Boolean.FALSE.equals(input.get("avatar"));
        var shortSide = ExportGeometry.shortSideOf(stringOf(input.get("resolution")));
        ffmpeg.requireAvailable();

        var loaded = load(job.targetDocId());
        var head = loaded.head();
        var snapshot = loaded.snapshot();
        var paged = mapOf(mapOf(snapshot.get("layouts")).get("paged"));
        var rawPages = pagesOf(paged.get("pages"));
        var pages = PresentationPages.read(snapshot);
        if (pages.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "演示还没有页");
        }
        var design = ExportGeometry.designOf(paged.get("design"));
        var output = ExportGeometry.outputSize(design, shortSide);
        var scale = (double) output.width() / design.width();
        var avatarFrame = avatarFrameOf(paged.get("tracks"));
        var avatarSquare =
                avatarFrame == null
                        ? null
                        : ExportGeometry.avatarSquare(avatarFrame, scale, output);
        var report = new Report();
        if (withAvatar && avatarSquare == null) {
            report.warnings.add("分页视图没有数字人轨道，未叠加数字人");
        }
        var allowedUploaders = new HashSet<Long>();
        allowedUploaders.add(job.ownerId());
        if (head.ownerId() != null) {
            allowedUploaders.add(head.ownerId());
        }

        var deadline = Instant.now().plus(TIME_LIMIT);
        // 步数：逐页准备 + 逐页合成 + 拼接 + 上传
        var total = pages.size() * 2 + 2;
        Path workDir = null;
        try {
            workDir = Files.createTempDirectory("aaf-sdoc-export-");
            var dir = workDir;
            var units = PresentationPages.unitsOf(snapshot);
            var segments = new ArrayList<Composition.Segment>();
            var srtCues = new ArrayList<ExportSubtitles.Cue>();
            // 已排好画面的时长（整帧），字幕、每页起点与下一页起点都按它算
            var timeline = new Timeline();
            try (var renderer =
                    new SlideRenderer(
                            units, design, output, asset -> assets.read(asset, allowedUploaders))) {
                for (var page : pages) {
                    var label = label(page);
                    context.progress(
                            page.index(),
                            total,
                            "准备 第 %d/%d 页".formatted(page.index() + 1, pages.size()));
                    var raw =
                            page.index() < rawPages.size()
                                    ? rawPages.get(page.index())
                                    : Map.<String, Object>of();
                    var prefix = "p%03d".formatted(page.index() + 1);
                    timeline.begin(page.index());
                    var offsetMs = timeline.offsetMs();

                    // 背景静图
                    var skipped = new ArrayList<String>();
                    var image = renderer.render(raw, skipped);
                    skipped.forEach(item -> report.skipped.add(entry(page, "element", item)));
                    var background = prefix + ".png";
                    ImageIO.write(image, "png", dir.resolve(background).toFile());

                    // 配音与时长
                    var narration = page.narration();
                    var cues = cuesOf(narration);
                    var audioAsset = audioAsset(narration);
                    String audio = null;
                    long audioMs = 0;
                    if (audioAsset != null) {
                        var bytes = assets.read(audioAsset, allowedUploaders);
                        if (bytes != null && write(bytes, dir.resolve(prefix + ".wav"))) {
                            audio = prefix + ".wav";
                            audioMs = wavDurationMs(dir.resolve(audio));
                        } else {
                            report.warnings.add(label + "的配音文件无法读取，按估算时长静音");
                        }
                    }
                    var cueEnd =
                            cues.stream().mapToLong(ExportSubtitles.Cue::endMs).max().orElse(0);
                    // 页尾停顿（AAF-145）：末句 pauseMs，不在整页 WAV 中，计入页时长
                    var tailPause = tailPauseMs(narration);
                    if (PresentationPages.audioStale(narration)) {
                        // 仍用现有音频导出，只提示
                        report.warnings.add(label + "配音待更新");
                    }
                    long durationMs;
                    if (audio != null) {
                        durationMs = pageDurationMs(audioMs, cueEnd, tailPause);
                    } else {
                        durationMs = silentDurationMs(raw, narration, cueEnd + tailPause);
                        var silent = new LinkedHashMap<String, Object>();
                        silent.put("page", page.index());
                        silent.put("durationMs", durationMs);
                        report.silentPages.add(silent);
                    }
                    var pageCues = clip(cues, durationMs);

                    // 数字人
                    var clips = new ArrayList<FfmpegCommands.AvatarClip>();
                    if (withAvatar && avatarSquare != null && page.narrationId() != null) {
                        var reason = avatarMissingReason(narration, audio != null);
                        if (reason == null) {
                            reason =
                                    downloadClips(
                                            narration,
                                            prefix,
                                            dir,
                                            durationMs,
                                            allowedUploaders,
                                            clips);
                        }
                        if (reason != null) {
                            clips.clear();
                            report.avatarMissing.add(entry(page, "reason", reason));
                        }
                    }

                    // 字幕
                    String ass = null;
                    if (burn && !pageCues.isEmpty()) {
                        ass = prefix + ".ass";
                        Files.writeString(
                                dir.resolve(ass),
                                ExportSubtitles.ass(pageCues, captionStyle(raw, output, scale)),
                                StandardCharsets.UTF_8);
                    }
                    for (var cue : pageCues) {
                        srtCues.add(
                                new ExportSubtitles.Cue(
                                        cue.startMs() + offsetMs,
                                        cue.endMs() + offsetMs,
                                        cue.text()));
                    }

                    var target = prefix + ".mp4";
                    var spec =
                            new FfmpegCommands.PageSpec(
                                    background,
                                    durationMs,
                                    output,
                                    avatarSquare,
                                    clips,
                                    ass,
                                    target);
                    segments.add(new Composition.Segment(label, spec, audio));
                    timeline.advance(durationMs);
                }
            }
            var offsetMs = timeline.offsetMs();

            // 合成与拼接：逐页走片段缓存
            var stats =
                    compositionRenderer.render(
                            new Composition(segments),
                            dir,
                            "out.mp4",
                            job.ownerId(),
                            deadline,
                            context,
                            pages.size(),
                            total);
            report.cache.put("hit", stats.hit());
            report.cache.put("miss", stats.miss());

            // 上传
            context.progress(total - 1, total, "上传视频");
            context.checkCancelled();
            var video =
                    fileStorage.uploadFromBytes(
                            Files.readAllBytes(dir.resolve("out.mp4")),
                            "sdoc/export/%s/%s.mp4".formatted(head.uid(), job.uid()),
                            SdocAssets.fileName(snapshot.get("title"), ".mp4"),
                            VIDEO_MIME,
                            job.ownerId(),
                            VIDEO_LIMITS);
            var result = new LinkedHashMap<String, Object>();
            result.put("fileId", video.fileId());
            result.put("url", "/api/system/files/%d/content".formatted(video.fileId()));
            result.put("durationMs", offsetMs);
            result.put("versionNo", head.versionNo());
            result.put("pages", timeline.pages());
            if (!burn && !srtCues.isEmpty()) {
                var srt =
                        fileStorage.uploadFromBytes(
                                ExportSubtitles.srt(srtCues).getBytes(StandardCharsets.UTF_8),
                                "sdoc/export/%s/%s.srt".formatted(head.uid(), job.uid()),
                                SdocAssets.fileName(snapshot.get("title"), ".srt"),
                                SRT_MIME,
                                job.ownerId(),
                                SRT_LIMITS);
                result.put("subtitleFileId", srt.fileId());
            } else if (!burn) {
                report.warnings.add("演示没有字幕，未生成 .srt 文件");
            }
            context.saveResult(job.targetDocId(), result);
            log.info(
                    "导出视频完成 job={} 页数={} 缓存命中={} 时长={}ms 版本={} 文件={}",
                    job.uid(),
                    pages.size(),
                    stats.hit(),
                    offsetMs,
                    head.versionNo(),
                    video.fileId());
            return new SdocJobOutcome(job.targetDocId(), result, report.toMap());
        } catch (IOException io) {
            log.error("导出视频读写临时文件失败 job={}", job.uid(), io);
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "导出失败：服务器临时文件读写出错，请稍后重试");
        } finally {
            deleteQuietly(workDir);
        }
    }

    // ---------------------------------------------------------------- 快照

    /** 读文档头与快照；读取前后版本不一致时重读（至多 3 次），保证版本号与快照对应。 */
    @SuppressWarnings("unchecked")
    private Loaded load(Long docId) {
        if (docId == null) {
            throw new BusinessException(GlobalErrorCode.NOT_FOUND, NOT_FOUND);
        }
        for (var attempt = 0; attempt < 3; attempt++) {
            var head =
                    docStore.findHeadById(docId)
                            .orElseThrow(
                                    () ->
                                            new BusinessException(
                                                    GlobalErrorCode.NOT_FOUND, NOT_FOUND));
            if (docService.find(head.uid().toString()).isEmpty()) {
                throw new BusinessException(GlobalErrorCode.NOT_FOUND, "演示不存在或无权读取");
            }
            var snapshot =
                    docStore.findSnapshotJson(docId)
                            .map(
                                    json ->
                                            (Map<String, Object>)
                                                    JsonUtils.parseObject(json, Map.class))
                            .orElseThrow(
                                    () ->
                                            new BusinessException(
                                                    GlobalErrorCode.NOT_FOUND, NOT_FOUND));
            var after = docStore.findHeadById(docId).orElse(head);
            if (Objects.equals(head.headVersionId(), after.headVersionId())) {
                return new Loaded(head, snapshot);
            }
        }
        throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "演示正在频繁修改，请稍后再导出");
    }

    /** 分页视图 tracks 中第一个 avatar 节点的 frame；没有时为空。 */
    static Frame avatarFrameOf(Object tracks) {
        for (var track : listOf(tracks)) {
            for (var node : listOf(track.get("nodes"))) {
                if ("avatar".equals(node.get("widget"))) {
                    var frame = ExportGeometry.frameOf(node.get("frame"));
                    if (frame != null) {
                        return frame;
                    }
                }
            }
        }
        return null;
    }

    /** 本页字幕节点（widget = caption）的位置与字号，换算到输出坐标；没有字幕节点时用默认位置。 */
    static ExportSubtitles.Style captionStyle(Map<?, ?> page, Size output, double scale) {
        for (var layer : listOf(page.get("layers"))) {
            for (var node : listOf(layer.get("nodes"))) {
                if ("caption".equals(node.get("widget"))) {
                    var frame = ExportGeometry.frameOf(node.get("frame"));
                    var style = mapOf(node.get("style"));
                    var size =
                            style.get("size") instanceof Number n && n.doubleValue() > 0
                                    ? n.doubleValue()
                                    : ExportSubtitles.DEFAULT_FONT_SIZE;
                    return new ExportSubtitles.Style(
                            output,
                            frame == null ? null : ExportGeometry.scale(frame, scale),
                            (int) Math.round(size * scale),
                            stringOf(style.get("color")));
                }
            }
        }
        return new ExportSubtitles.Style(
                output, null, (int) Math.round(ExportSubtitles.DEFAULT_FONT_SIZE * scale), null);
    }

    // ---------------------------------------------------------------- 配音

    /** 句子：text、startMs、endMs（相对本页）。 */
    static List<ExportSubtitles.Cue> cuesOf(Map<String, Object> narration) {
        var cues = new ArrayList<ExportSubtitles.Cue>();
        for (var cue : listOf(narration.get("cues"))) {
            var text = stringOf(cue.get("text"));
            var start = longOf(cue.get("startMs"));
            var end = longOf(cue.get("endMs"));
            if (text != null && !text.isBlank() && end > start) {
                cues.add(new ExportSubtitles.Cue(start, end, text));
            }
        }
        return cues;
    }

    /** 截到本页时长内。 */
    private static List<ExportSubtitles.Cue> clip(List<ExportSubtitles.Cue> cues, long durationMs) {
        var result = new ArrayList<ExportSubtitles.Cue>();
        for (var cue : cues) {
            if (cue.startMs() < durationMs) {
                result.add(
                        new ExportSubtitles.Cue(
                                cue.startMs(), Math.min(cue.endMs(), durationMs), cue.text()));
            }
        }
        return result;
    }

    /** 整页音频的素材引用：timing = audio 且有 audio.id 时（平台文件或白名单内的外部地址）。 */
    static Map<String, Object> audioAsset(Map<String, Object> narration) {
        var audio = mapOf(narration.get("audio"));
        if ("audio".equals(narration.get("timing")) && audio.get("id") != null) {
            return audio;
        }
        return null;
    }

    /** 字节写入临时目录；失败返回 false。 */
    private static boolean write(byte[] bytes, Path target) {
        try {
            Files.write(target, bytes);
            return true;
        } catch (IOException failure) {
            log.warn("导出写临时文件失败 {}: {}", target, failure.getMessage());
            return false;
        }
    }

    /** 有配音页的时长（AAF-145）：整页音频时长、末句终点加页尾停顿，取较大者，至少 1 秒；整帧取整在拼接时做。 */
    static long pageDurationMs(long audioMs, long cueEnd, long tailPauseMs) {
        return Math.max(Math.max(audioMs, cueEnd + tailPauseMs), MIN_PAGE_MS);
    }

    /** 页尾停顿：末句的 {@code pauseMs}，未设时 {@value #DEFAULT_TAIL_PAUSE_MS} 毫秒；没有句子时为 0。 */
    static long tailPauseMs(Map<String, Object> narration) {
        var cues = listOf(narration.get("cues"));
        if (cues.isEmpty()) {
            return 0;
        }
        return cues.getLast().get("pauseMs") instanceof Number pause
                ? Math.max(0, pause.longValue())
                : DEFAULT_TAIL_PAUSE_MS;
    }

    /** 无配音页的时长：页设定的手动时长、估算句子时间的终点（含页尾停顿）、按讲稿字数估算，取较大者，至少 3 秒。 */
    static long silentDurationMs(Map<?, ?> page, Map<String, Object> narration, long cueEnd) {
        var duration = mapOf(page.get("duration"));
        long manual = "manual".equals(duration.get("mode")) ? longOf(duration.get("ms")) : 0;
        var transcript = stringOf(narration.get("transcript"));
        long byChars =
                transcript == null
                        ? 0
                        : transcript.codePoints().filter(c -> !Character.isWhitespace(c)).count()
                                * MS_PER_CHAR;
        if (manual > 0) {
            return Math.max(manual, MIN_PAGE_MS);
        }
        return Math.max(Math.max(cueEnd, byChars), MIN_SILENT_MS);
    }

    /** 数字人不能叠加的原因；可叠加时为空。 */
    static String avatarMissingReason(Map<String, Object> narration, boolean hasAudio) {
        var avatar = mapOf(narration.get("avatar"));
        if (!hasAudio) {
            return "没有配音";
        }
        if (listOf(avatar.get("segments")).isEmpty()) {
            return "未生成数字人视频";
        }
        var audioHash = stringOf(narration.get("audioHash"));
        if (Boolean.TRUE.equals(avatar.get("stale"))
                || (audioHash != null && !audioHash.equals(stringOf(avatar.get("audioHash"))))) {
            return "数字人视频已过期";
        }
        return null;
    }

    /** 下载数字人段；有段无法读取时返回原因（本页不叠加）。 */
    private String downloadClips(
            Map<String, Object> narration,
            String prefix,
            Path dir,
            long durationMs,
            Set<Long> allowedUploaders,
            List<FfmpegCommands.AvatarClip> clips) {
        var k = 0;
        for (var segment : listOf(mapOf(narration.get("avatar")).get("segments"))) {
            var video = mapOf(segment.get("video"));
            var start = longOf(segment.get("startMs"));
            var end = Math.min(longOf(segment.get("endMs")), durationMs);
            if (video.isEmpty() || end <= start) {
                continue;
            }
            var name = "%s-a%d.mp4".formatted(prefix, k++);
            var bytes = assets.read(video, allowedUploaders);
            if (bytes == null || !write(bytes, dir.resolve(name))) {
                return "数字人视频文件无法读取";
            }
            clips.add(
                    new FfmpegCommands.AvatarClip(
                            name, start, end, longOf(segment.get("offsetMs"))));
        }
        return clips.isEmpty() ? "未生成数字人视频" : null;
    }

    /**
     * WAV 时长：按 fmt 块的 byteRate 与 data 块大小计算；data 大小无效时按文件剩余长度。
     *
     * @return 毫秒；无法解析时为 0
     */
    static long wavDurationMs(Path wav) throws IOException {
        byte[] header;
        long fileSize = Files.size(wav);
        try (InputStream in = Files.newInputStream(wav)) {
            header = in.readNBytes(64 * 1024);
        }
        return wavDurationMs(header, fileSize);
    }

    static long wavDurationMs(byte[] header, long fileSize) {
        if (header.length < 12
                || !"RIFF".equals(new String(header, 0, 4, StandardCharsets.US_ASCII))
                || !"WAVE".equals(new String(header, 8, 4, StandardCharsets.US_ASCII))) {
            return 0;
        }
        var buffer = ByteBuffer.wrap(header).order(ByteOrder.LITTLE_ENDIAN);
        long byteRate = 0;
        var position = 12;
        while (position + 8 <= header.length) {
            var id = new String(header, position, 4, StandardCharsets.US_ASCII);
            long size = buffer.getInt(position + 4) & 0xFFFFFFFFL;
            var body = position + 8;
            if ("fmt ".equals(id) && body + 12 <= header.length) {
                byteRate = buffer.getInt(body + 8) & 0xFFFFFFFFL;
            } else if ("data".equals(id)) {
                var available = fileSize - body;
                var data = size == 0 || size > available ? available : size;
                return byteRate <= 0 ? 0 : data * 1000 / byteRate;
            }
            position = (int) Math.min(Integer.MAX_VALUE, body + size + (size & 1));
        }
        return 0;
    }

    // ---------------------------------------------------------------- 文件

    private static void deleteQuietly(Path dir) {
        if (dir == null) {
            return;
        }
        try (var walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder())
                    .forEach(
                            path -> {
                                try {
                                    Files.deleteIfExists(path);
                                } catch (IOException ignored) {
                                    // 继续删除其余文件
                                }
                            });
        } catch (IOException | RuntimeException failure) {
            log.warn("导出临时目录删除失败 dir={}: {}", dir, failure.getMessage());
        }
    }

    // ---------------------------------------------------------------- 工具

    private static Map<String, Object> entry(
            PresentationPages.Page page, String key, String value) {
        var map = new LinkedHashMap<String, Object>();
        map.put("page", page.index());
        map.put(key, value);
        return map;
    }

    private static String label(PresentationPages.Page page) {
        return "第 " + (page.index() + 1) + " 页";
    }

    static Map<String, Object> mapOf(Object value) {
        var map = new HashMap<String, Object>();
        if (value instanceof Map<?, ?> source) {
            source.forEach((key, item) -> map.put(String.valueOf(key), item));
        }
        return map;
    }

    static List<Map<String, Object>> listOf(Object value) {
        var list = new ArrayList<Map<String, Object>>();
        if (value instanceof List<?> source) {
            for (var item : source) {
                if (item instanceof Map<?, ?>) {
                    list.add(mapOf(item));
                }
            }
        }
        return list;
    }

    /** 分页视图的页：保持下标与 {@link PresentationPages#read} 一致，不是对象的项为空 Map。 */
    static List<Map<String, Object>> pagesOf(Object value) {
        var list = new ArrayList<Map<String, Object>>();
        if (value instanceof List<?> source) {
            source.forEach(item -> list.add(mapOf(item)));
        }
        return list;
    }

    private static long longOf(Object value) {
        return value instanceof Number number ? number.longValue() : 0;
    }

    private static String stringOf(Object value) {
        return value == null ? null : value.toString();
    }
}
