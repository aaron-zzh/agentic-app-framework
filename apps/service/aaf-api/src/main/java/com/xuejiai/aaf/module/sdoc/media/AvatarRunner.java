package com.xuejiai.aaf.module.sdoc.media;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.UnaryOperator;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.intelligent.ai.video.WanS2vClient;
import com.xuejiai.aaf.framework.storage.UploadLimits;
import com.xuejiai.aaf.module.digitalhuman.api.DigitalHumanVideoApi;
import com.xuejiai.aaf.module.sdoc.job.SdocJobContext;
import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobOutcome;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRunner;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 数字人口型视频执行器（{@link SdocJobKind#AVATAR}，AAF-144 #14404）。
 *
 * <p>每页：读整页 WAV → 超过 {@link WanS2vClient#MAX_AUDIO_MS} 时按句边界切段（{@link AvatarSegments}），每段单独拼 WAV →
 * 上传并取临时公网地址 → {@link WanS2vClient} 检测形象图、生成、轮询 → 视频地址立即转存为平台文件 → 按 {@code usage.duration} 扣数字人积分。写
 * {@code avatar = {digitalHumanId, audioHash, stale: false, segments[{video: {source, id}, startMs,
 * endMs, offsetMs}]}}（video 为素材引用，生成的段为平台文件；offsetMs 为视频相对配音的偏移，见 AvatarSync），不拼接视频。
 *
 * <p>跳过：没有配音（{@code timing != audio} 或无整页音频）的页与配音待更新（{@code audioStale = true}，AAF-145）的页记入报告；数字人与
 * audioHash 未变且未过期的页（除非 force）；批量生成（任务输入 {@code reviewedOnly}）时审核未通过的页记入报告 {@code
 * unreviewed}（#14417，force 不绕过）。数字人取任务输入，未给时取演示课程设定中的讲解数字人（#14414）；形象图由数字人模块按 id 读取。
 *
 * <p>开始前按估算时长预检积分；每段完成后把已生成的段记入任务结果，失败重试时同一页同一音频的已完成段不再生成、不再扣费。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AvatarRunner implements SdocJobRunner {

    private static final String AUDIO_MIME = "audio/wav";
    private static final String VIDEO_MIME = "video/mp4";

    /** 数字人视频段走独立上限，不放宽用户上传的默认限制。 */
    private static final UploadLimits VIDEO_LIMITS =
            new UploadLimits(Set.of(VIDEO_MIME), 100L * 1024 * 1024);

    private static final String DONE_KEY = "avatarSegments";
    private static final Duration AUDIO_URL_EXPIRY = Duration.ofHours(2);

    private final SdocMediaWriter writer;
    private final WanS2vClient wanS2vClient;
    private final DigitalHumanVideoApi digitalHumanVideoApi;
    private final FileStoragePort fileStorage;
    private final SdocAssets assets;
    private final FfmpegCli ffmpeg;

    @Override
    public String kind() {
        return SdocJobKind.AVATAR;
    }

    /** 一页的生成计划。 */
    private record Plan(
            PresentationPages.Page page,
            Map<?, ?> audio,
            String audioHash,
            List<AvatarSegments.Segment> segments) {}

    @Override
    public SdocJobOutcome run(SdocJobContext context) {
        var job = context.job();
        var previous = context.result();
        if (previous.get("versionNo") instanceof Number) {
            return new SdocJobOutcome(job.targetDocId(), previous, job.report());
        }
        var input = context.input();
        var force = Boolean.TRUE.equals(input.get("force"));
        var docRef = String.valueOf(input.get("target"));
        var warnings = new ArrayList<String>();
        var snapshot = writer.snapshot(context);
        // 数字人：任务输入优先，其次演示课程设定中的讲解数字人（#14414）
        var inputDigitalHumanId =
                SdocMediaService.digitalHumanIdOf(stringOf(input.get("digitalHumanId")));
        var digitalHumanId =
                inputDigitalHumanId != null
                        ? inputDigitalHumanId
                        : SdocMediaService.digitalHumanIdOf(
                                CourseSettings.read(snapshot).digitalHumanId());
        if (digitalHumanId == null) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "生成数字人视频须选择数字人");
        }
        // 审核门控（#14417）：批量生成（reviewedOnly）只为审核通过的页生成，force 不绕过；改稿后哈希不同即视为未通过
        var gated = SdocMediaWriter.reviewedPages(snapshot, input, warnings);
        var selected = gated.kept();

        // 计划
        var plans = new ArrayList<Plan>();
        for (var page : selected) {
            var data = page.narration();
            var audio = TranscriptRunner.mapOf(data.get("audio"));
            var audioHash = stringOf(data.get("audioHash"));
            if (!"audio".equals(data.get("timing"))
                    || audio.get("id") == null
                    || audioHash.isBlank()) {
                warnings.add(SdocMediaWriter.label(page) + "还没有配音，已跳过");
                continue;
            }
            // 时间线改了停顿（AAF-145）：须先重新配音，force 不绕过
            if (PresentationPages.audioStale(data)) {
                warnings.add(SdocMediaWriter.label(page) + "配音待更新，已跳过");
                continue;
            }
            var avatar = TranscriptRunner.mapOf(data.get("avatar"));
            if (!force
                    && audioHash.equals(avatar.get("audioHash"))
                    && !Boolean.TRUE.equals(avatar.get("stale"))
                    && digitalHumanId.toString().equals(stringOf(avatar.get("digitalHumanId")))
                    && avatar.get("segments") instanceof List<?> existing
                    && !existing.isEmpty()) {
                continue;
            }
            var cues = TranscriptRunner.listOf(data.get("cues"));
            var starts = new ArrayList<Long>(cues.size());
            long totalMs = 0;
            for (var cue : cues) {
                starts.add(longOf(cue.get("startMs")));
                totalMs = Math.max(totalMs, longOf(cue.get("endMs")));
            }
            try {
                plans.add(
                        new Plan(
                                page,
                                audio,
                                audioHash,
                                AvatarSegments.plan(starts, totalMs, WanS2vClient.MAX_AUDIO_MS)));
            } catch (AvatarSegments.SentenceTooLongException tooLong) {
                throw new BusinessException(
                        GlobalErrorCode.BAD_REQUEST,
                        "%s第 %d 句音频超过 19 秒，请拆短后重新配音"
                                .formatted(
                                        SdocMediaWriter.label(page), tooLong.sentenceIndex() + 1));
            }
        }
        if (plans.isEmpty()) {
            return new SdocJobOutcome(
                    job.targetDocId(),
                    new LinkedHashMap<>(previous),
                    SdocMediaWriter.report(warnings, gated));
        }

        // 形象图与积分预检
        var image = digitalHumanVideoApi.requireAvatarImage(digitalHumanId);
        var done = doneSegments(previous);
        var estimated = 0;
        var totalSegments = 0;
        for (var plan : plans) {
            var reused = reusable(done, plan, digitalHumanId).size();
            for (var k = reused; k < plan.segments().size(); k++) {
                estimated +=
                        digitalHumanVideoApi.estimateVideoCredits(
                                seconds(plan.segments().get(k).durationMs()));
            }
            totalSegments += plan.segments().size();
        }
        if (estimated > 0 && !digitalHumanVideoApi.hasEnoughCredits(job.ownerId(), estimated)) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "积分不足：生成数字人视频预计需要 " + estimated + " 积分");
        }

        // 逐页逐段生成
        var progressDone = 0;
        var results = new LinkedHashMap<String, Map<String, Object>>();
        var labels = new LinkedHashMap<String, String>();
        for (var plan : plans) {
            var page = plan.page();
            var segments = new ArrayList<>(reusable(done, plan, digitalHumanId));
            progressDone += segments.size();
            byte[] pagePcm = null;
            for (var k = segments.size(); k < plan.segments().size(); k++) {
                var segment = plan.segments().get(k);
                context.progress(
                        progressDone,
                        totalSegments,
                        "生成数字人 %s 第 %d/%d 段"
                                .formatted(
                                        SdocMediaWriter.label(page),
                                        k + 1,
                                        plan.segments().size()));
                if (pagePcm == null) {
                    pagePcm = readPcm(plan.audio(), page, job.ownerId());
                }
                segments.add(
                        generate(
                                context,
                                docRef,
                                snapshot.get("title"),
                                plan,
                                k,
                                segment,
                                pagePcm,
                                image.imageUrl()));
                progressDone++;
                done.put(page.narrationId(), doneEntry(plan, digitalHumanId, segments));
                var saved = new LinkedHashMap<String, Object>(previous);
                saved.put(DONE_KEY, done);
                context.saveResult(job.targetDocId(), saved);
            }
            var avatar = new LinkedHashMap<String, Object>();
            avatar.put("digitalHumanId", digitalHumanId);
            avatar.put("audioHash", plan.audioHash());
            avatar.put("stale", Boolean.FALSE);
            avatar.put("segments", segments);
            results.put(page.narrationId(), avatar);
            labels.put(page.narrationId(), SdocMediaWriter.label(page));
        }
        context.progress(totalSegments, totalSegments + 1, "保存");

        var updates = new LinkedHashMap<String, UnaryOperator<Map<String, Object>>>();
        results.forEach(
                (narrationId, avatar) ->
                        updates.put(
                                narrationId,
                                data -> {
                                    var copy = new LinkedHashMap<String, Object>(avatar);
                                    if (!Objects.equals(
                                            avatar.get("audioHash"), data.get("audioHash"))) {
                                        // 生成期间重新配音：视频照存，标过期
                                        copy.put("stale", Boolean.TRUE);
                                        warnings.add(
                                                labels.get(narrationId) + "的配音在生成期间被修改，数字人视频已标为过期");
                                    }
                                    data.put("avatar", copy);
                                    return data;
                                }));
        var written = writer.save(context, docRef, updates, labels, warnings);
        var result = new LinkedHashMap<String, Object>();
        result.put("pages", results.size());
        if (written.versionNo() != null) {
            result.put("versionNo", written.versionNo());
        }
        log.info("数字人视频完成 job={} 页数={} 版本={}", job.uid(), results.size(), written.versionNo());
        return new SdocJobOutcome(written.docId(), result, SdocMediaWriter.report(warnings, gated));
    }

    /** 生成一段：拼 WAV、上传、取公网地址、生成、转存、扣费。 */
    private Map<String, Object> generate(
            SdocJobContext context,
            String docRef,
            Object title,
            Plan plan,
            int index,
            AvatarSegments.Segment segment,
            byte[] pagePcm,
            String imageUrl) {
        var job = context.job();
        var label = SdocMediaWriter.label(plan.page());
        var wav = WavAudio.wrap(WavAudio.slice(pagePcm, segment.startMs(), segment.endMs()));
        if (wav.length >= WanS2vClient.MAX_AUDIO_BYTES) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, label + "音频超过 15 MB");
        }
        if (segment.durationMs() > WanS2vClient.MAX_AUDIO_MS) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, label + "音频超过 20 秒");
        }
        var audio =
                fileStorage.uploadFromBytes(
                        wav,
                        "sdoc/avatar/%s/%s-%d.wav".formatted(docRef, plan.audioHash(), index),
                        AUDIO_MIME,
                        job.ownerId());
        var audioUrl =
                publicUrl(fileStorage.prepareExternalAccessByKey(audio.key(), AUDIO_URL_EXPIRY));
        var clip = wanS2vClient.generate(imageUrl, audioUrl, context::checkCancelled);
        var video =
                fileStorage.uploadFromUrl(
                        clip.videoUrl(),
                        "sdoc/avatar/%s/%s.mp4".formatted(docRef, clip.taskId()),
                        SdocAssets.fileName(
                                title,
                                "-%s数字人%s.mp4"
                                        .formatted(
                                                label,
                                                plan.segments().size() > 1
                                                        ? "-" + (index + 1)
                                                        : "")),
                        VIDEO_MIME,
                        job.ownerId(),
                        VIDEO_LIMITS);
        var seconds =
                clip.durationSeconds() > 0
                        ? (int) Math.ceil(clip.durationSeconds())
                        : seconds(segment.durationMs());
        // 幂等键含执行次数：重试会重新生成并再次产生供应商费用；同一次执行重复结算返回原流水
        digitalHumanVideoApi.chargeVideo(
                job.ownerId(),
                seconds,
                "sdoc-avatar:%s:%d:%s:%d"
                        .formatted(job.uid(), job.attempt(), plan.page().narrationId(), index),
                Objects.requireNonNullElse(job.createTime(), Instant.EPOCH));
        log.info("数字人视频段完成 job={} {} 第 {} 段 时长 {}s", job.uid(), label, index + 1, seconds);
        var videoAsset = new LinkedHashMap<String, Object>();
        videoAsset.put("source", "sys.file");
        videoAsset.put("id", String.valueOf(video.fileId()));
        videoAsset.put("hint", Map.of("mediaType", "video"));
        var result = new LinkedHashMap<String, Object>();
        result.put("video", videoAsset);
        result.put("startMs", segment.startMs());
        result.put("endMs", segment.endMs());
        result.put("offsetMs", measureOffset(context, video.key(), wav, label, index));
        return result;
    }

    /** 视频相对本段配音的偏移（见 AvatarSync）：供应商会裁掉音频开头一小段，口型整体提前。解不出音轨或对不上时为 0，并记日志，不影响生成结果。 */
    private int measureOffset(
            SdocJobContext context, String videoKey, byte[] wav, String label, int index) {
        try (var in = fileStorage.openByKey(videoKey)) {
            var clipPcm = ffmpeg.decodePcm(in.readAllBytes(), context::checkCancelled);
            var measured = AvatarSync.offsetMs(WavAudio.pcmOf(wav), clipPcm);
            var offset = AvatarSync.delayMs(measured);
            log.info("数字人视频段偏移 {} 第 {} 段 实测 {}ms 推迟 {}ms", label, index + 1, measured, offset);
            return offset;
        } catch (java.io.IOException | BusinessException unavailable) {
            log.warn(
                    "数字人视频段偏移测量失败 {} 第 {} 段，按 0 处理: {}",
                    label,
                    index + 1,
                    unavailable.getMessage());
            return 0;
        }
    }

    /** 整页配音的 PCM：平台文件须为本人上传，外部地址须在白名单内（见 SdocAssets）。 */
    private byte[] readPcm(Map<?, ?> audio, PresentationPages.Page page, long ownerId) {
        var bytes = assets.read(audio, Set.of(ownerId));
        if (bytes == null) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, SdocMediaWriter.label(page) + "的配音文件无法读取，请重新配音");
        }
        try {
            return WavAudio.pcmOf(bytes);
        } catch (RuntimeException invalid) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST,
                    SdocMediaWriter.label(page) + "的配音不是有效的 WAV，请重新配音");
        }
    }

    /** 供应商只接受公网 http(s) 地址；本地存储得到 data URL，不可用。 */
    private static String publicUrl(String url) {
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "数字人视频需要云存储：形象图与音频须为公网可下载地址，当前文件存储为本地存储");
        }
        return url;
    }

    /** 上次执行已完成的段：配音单元 id → {audioHash, digitalHumanId, segments}。 */
    private static LinkedHashMap<String, Object> doneSegments(Map<String, Object> previous) {
        var done = new LinkedHashMap<String, Object>();
        if (previous.get(DONE_KEY) instanceof Map<?, ?> map) {
            map.forEach((key, value) -> done.put(String.valueOf(key), value));
        }
        return done;
    }

    /** 可沿用的已完成段：同一音频、同一数字人、段边界一致的前缀。 */
    private static List<Map<String, Object>> reusable(
            Map<String, Object> done, Plan plan, Long digitalHumanId) {
        var entry = TranscriptRunner.mapOf(done.get(plan.page().narrationId()));
        if (!plan.audioHash().equals(entry.get("audioHash"))
                || !digitalHumanId.toString().equals(stringOf(entry.get("digitalHumanId")))) {
            return List.of();
        }
        var segments = TranscriptRunner.listOf(entry.get("segments"));
        var reusable = new ArrayList<Map<String, Object>>();
        for (var i = 0; i < segments.size() && i < plan.segments().size(); i++) {
            var segment = segments.get(i);
            var planned = plan.segments().get(i);
            if (longOf(segment.get("startMs")) != planned.startMs()
                    || longOf(segment.get("endMs")) != planned.endMs()) {
                break;
            }
            reusable.add(segment);
        }
        return reusable;
    }

    private static Map<String, Object> doneEntry(Plan plan, Long digitalHumanId, List<?> segments) {
        var entry = new LinkedHashMap<String, Object>();
        entry.put("audioHash", plan.audioHash());
        entry.put("digitalHumanId", digitalHumanId.toString());
        entry.put("segments", new ArrayList<>(segments));
        return entry;
    }

    private static int seconds(long ms) {
        return (int) Math.max(1, Math.ceil(ms / 1000.0));
    }

    private static long longOf(Object value) {
        return value instanceof Number number ? number.longValue() : 0;
    }

    private static String stringOf(Object value) {
        return value == null ? "" : value.toString();
    }
}
