package com.xuejiai.aaf.module.sdoc.media;

import java.io.IOException;
import java.time.Duration;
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
 * {@code avatar = {digitalHumanId, audioHash, stale: false, segments[{fileId, startMs,
 * endMs}]}}，不拼接视频。
 *
 * <p>跳过：没有配音（{@code timing != audio} 或无整页音频）的页记入报告；数字人与 audioHash 未变且未过期的页（除非 force）。形象图由数字人模块按 id
 * 读取。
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

    @Override
    public String kind() {
        return SdocJobKind.AVATAR;
    }

    /** 一页的生成计划。 */
    private record Plan(
            PresentationPages.Page page,
            String audioFileId,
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
        var digitalHumanId =
                SdocMediaService.digitalHumanIdOf(stringOf(input.get("digitalHumanId")));
        if (digitalHumanId == null) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "生成数字人视频须选择数字人");
        }
        var warnings = new ArrayList<String>();
        var snapshot = writer.snapshot(context);
        var selected =
                SdocMediaWriter.selectedPages(PresentationPages.read(snapshot), input, warnings);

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
                                stringOf(audio.get("id")),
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
                    job.targetDocId(), new LinkedHashMap<>(previous), Map.of("warnings", warnings));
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
                    pagePcm = readPcm(plan.audioFileId(), page);
                }
                segments.add(
                        generate(context, docRef, plan, k, segment, pagePcm, image.imageUrl()));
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
        return new SdocJobOutcome(written.docId(), result, Map.of("warnings", warnings));
    }

    /** 生成一段：拼 WAV、上传、取公网地址、生成、转存、扣费。 */
    private Map<String, Object> generate(
            SdocJobContext context,
            String docRef,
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
                        VIDEO_MIME,
                        job.ownerId(),
                        VIDEO_LIMITS);
        var seconds =
                clip.durationSeconds() > 0
                        ? (int) Math.ceil(clip.durationSeconds())
                        : seconds(segment.durationMs());
        digitalHumanVideoApi.chargeVideo(
                job.ownerId(),
                seconds,
                "sdoc-avatar:%s:%s:%d".formatted(job.uid(), plan.page().narrationId(), index));
        log.info("数字人视频段完成 job={} {} 第 {} 段 时长 {}s", job.uid(), label, index + 1, seconds);
        var result = new LinkedHashMap<String, Object>();
        result.put("fileId", video.fileId());
        result.put("startMs", segment.startMs());
        result.put("endMs", segment.endMs());
        return result;
    }

    private byte[] readPcm(String fileId, PresentationPages.Page page) {
        try {
            var stored = fileStorage.get(Long.valueOf(fileId));
            try (var stream = fileStorage.openByKey(stored.key())) {
                return WavAudio.pcmOf(stream.readAllBytes());
            }
        } catch (IOException | NumberFormatException unreadable) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, SdocMediaWriter.label(page) + "的配音文件无法读取，请重新配音");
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
