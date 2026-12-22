package com.xuejiai.aaf.module.sdoc.media;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.engine.cache.ConfigCacheManager;
import com.xuejiai.aaf.framework.intelligent.ai.speech.SpeechService;
import com.xuejiai.aaf.framework.intelligent.ai.speech.TimedSynthesisResult;
import com.xuejiai.aaf.framework.intelligent.core.model.AiModel;
import com.xuejiai.aaf.framework.intelligent.core.registry.AiServiceRegistry;
import com.xuejiai.aaf.module.sdoc.job.SdocJobContext;
import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobOutcome;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRunner;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.extern.slf4j.Slf4j;

/**
 * 配音执行器（{@link SdocJobKind#NARRATION}，AAF-144 #14403）。
 *
 * <p>每页：讲稿分句 → 句子 hash（文本 + 音色 + 语速 + 模型）与旧 {@code cues[].audio.hash} 相同则复用已存的句子
 * WAV，否则带字级时间合成并存为平台文件 → 句间插静音（{@code pauseMs}，默认 {@value #DEFAULT_PAUSE_MS}）拼接整页 WAV 并上传 → 写
 * cues（startMs/endMs 累计，words 按句起点偏移为相对整页）、audio、audioHash、voice、{@code timing = audio}；数字人依据的
 * audioHash 与新的不同则标过期。
 *
 * <p>末句的 {@code pauseMs} 是页尾停顿（AAF-145，默认 500 毫秒，由导出计入页时长），不插入整页 WAV；写入时移除「配音待更新」标记 {@code
 * audioStale}。
 *
 * <p>音色优先取任务输入，其次演示课程设定（#14414）、本页已有的 voice，最后为系统默认音色；语速同理，默认 1.0。整页音频哈希由各句 hash 与停顿得出，配音未变的页不重写。
 *
 * <p>审核门控（#14417）：批量生成（任务输入 {@code reviewedOnly}）时只配审核通过的页，其余页记入报告 {@code unreviewed}，force
 * 不绕过；单页手动配音不受门控。
 */
@Slf4j
@Component
public class NarrationRunner implements SdocJobRunner {

    static final long DEFAULT_PAUSE_MS = 300;
    private static final String AUDIO_MIME = "audio/wav";

    private final SdocMediaWriter writer;
    private final ConfigCacheManager configCacheManager;
    private final AiServiceRegistry aiServiceRegistry;
    private final FileStoragePort fileStorage;
    private final String defaultVoice;

    public NarrationRunner(
            SdocMediaWriter writer,
            ConfigCacheManager configCacheManager,
            AiServiceRegistry aiServiceRegistry,
            FileStoragePort fileStorage,
            @Value("${aaf.speech.tts.voice:longanhuan_v3}") String defaultVoice) {
        this.writer = writer;
        this.configCacheManager = configCacheManager;
        this.aiServiceRegistry = aiServiceRegistry;
        this.fileStorage = fileStorage;
        this.defaultVoice = defaultVoice;
    }

    @Override
    public String kind() {
        return SdocJobKind.NARRATION;
    }

    /** 一句的合成结果。 */
    private record Sentence(
            Map<String, Object> cue, byte[] pcm, long pauseMs, List<Map<String, Object>> words) {}

    /** 一页的配音结果。 */
    private record PageAudio(
            String transcript,
            List<Map<String, Object>> cues,
            String fileId,
            String audioHash,
            Map<String, Object> voice) {}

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
        // 审核门控（#14417）：批量生成（reviewedOnly）只配审核通过的页，force 不绕过
        var gated = SdocMediaWriter.reviewedPages(snapshot, input, warnings);
        var selected = gated.kept();
        var course = CourseSettings.read(snapshot);

        var model = configCacheManager.getAiModelByModelId(SpeechService.REALTIME_TTS_MODEL_ID);
        if (model == null) {
            throw new BusinessException(
                    GlobalErrorCode.SERVICE_UNAVAILABLE,
                    "配音模型未配置：" + SpeechService.REALTIME_TTS_MODEL_ID);
        }
        var speech = aiServiceRegistry.get(SpeechService.class, model);

        // 统计句数用于进度
        var total = 0;
        for (var page : selected) {
            total +=
                    NarrationText.splitSentences(stringOf(page.narration().get("transcript")))
                            .size();
        }
        var done = new int[] {0};
        var totalSentences = Math.max(1, total);

        var results = new LinkedHashMap<String, PageAudio>();
        var labels = new LinkedHashMap<String, String>();
        for (var page : selected) {
            var data = page.narration();
            var transcript = stringOf(data.get("transcript"));
            if (transcript.isBlank()) {
                warnings.add(SdocMediaWriter.label(page) + "还没有讲稿，已跳过");
                continue;
            }
            var oldVoice = TranscriptRunner.mapOf(data.get("voice"));
            var voice =
                    firstNonBlank(
                            stringOf(input.get("voice")),
                            course.voice(),
                            stringOf(oldVoice.get("voice")),
                            defaultVoice);
            var rate =
                    input.get("rate") instanceof Number inputRate
                            ? inputRate.doubleValue()
                            : course.rate() != null
                                    ? course.rate()
                                    : oldVoice.get("rate") instanceof Number oldRate
                                            ? oldRate.doubleValue()
                                            : CourseSettings.DEFAULT_RATE;
            var audio =
                    narrate(
                            context,
                            docRef,
                            page,
                            data,
                            transcript,
                            voice,
                            rate,
                            model,
                            speech,
                            force,
                            done,
                            totalSentences);
            if (audio == null) {
                continue;
            }
            results.put(page.narrationId(), audio);
            labels.put(page.narrationId(), SdocMediaWriter.label(page));
        }
        context.progress(totalSentences, totalSentences + 1, "保存");

        var updates = new LinkedHashMap<String, UnaryOperator<Map<String, Object>>>();
        results.forEach(
                (narrationId, audio) ->
                        updates.put(
                                narrationId,
                                data -> {
                                    if (!audio.transcript()
                                            .equals(stringOf(data.get("transcript")))) {
                                        warnings.add(
                                                labels.get(narrationId) + "的讲稿在配音期间被修改，未写入，请重新配音");
                                        return data;
                                    }
                                    return applyAudio(data, audio);
                                }));
        var written = writer.save(context, docRef, updates, labels, warnings);
        var result = new LinkedHashMap<String, Object>(context.result());
        result.put("pages", results.size());
        if (written.versionNo() != null) {
            result.put("versionNo", written.versionNo());
        }
        log.info("配音完成 job={} 页数={} 版本={}", job.uid(), results.size(), written.versionNo());
        return new SdocJobOutcome(written.docId(), result, SdocMediaWriter.report(warnings, gated));
    }

    /**
     * 配一页：逐句复用或合成，拼整页音频并上传。
     *
     * @return 配音结果；配音未变（非 force）时为空
     */
    private PageAudio narrate(
            SdocJobContext context,
            String docRef,
            PresentationPages.Page page,
            Map<String, Object> data,
            String transcript,
            String voice,
            double rate,
            AiModel model,
            SpeechService speech,
            boolean force,
            int[] done,
            int total) {
        var ownerId = context.job().ownerId();
        var modelName = model.getModelName();
        var oldCues = TranscriptRunner.listOf(data.get("cues"));
        var used = new boolean[oldCues.size()];
        var texts = NarrationText.splitSentences(transcript);
        var sentences = new ArrayList<Sentence>(texts.size());
        var hashParts = new ArrayList<Object>();
        var counter = 0;
        for (var i = 0; i < texts.size(); i++) {
            var text = texts.get(i);
            context.progress(
                    done[0],
                    total,
                    "配音 %s 第 %d/%d 句".formatted(SdocMediaWriter.label(page), i + 1, texts.size()));
            var old = matchCue(oldCues, used, text);
            var cue = new LinkedHashMap<String, Object>();
            String id = old == null ? null : stringOf(old.get("id"));
            if (id == null || id.isBlank()) {
                id =
                        page.narrationId()
                                + "-n"
                                + (++counter)
                                + "-"
                                + NarrationText.hash(text, i).substring(0, 6);
            }
            cue.put("id", id);
            cue.put("text", text);
            var pauseMs =
                    old != null && old.get("pauseMs") instanceof Number number
                            ? number.longValue()
                            : DEFAULT_PAUSE_MS;
            // 停顿只在旧 cue 有时写回；末句的停顿是页尾停顿（AAF-145），同样保留，导出计入页时长但不插入整页 WAV
            if (old != null && old.get("pauseMs") != null) {
                cue.put("pauseMs", pauseMs);
            }
            var hash = NarrationText.hash(text, voice, rate, modelName);
            var reused = force ? null : reuse(old, hash, data);
            Sentence sentence;
            if (reused != null) {
                cue.put("audio", old.get("audio"));
                sentence = new Sentence(cue, reused.pcm(), pauseMs, reused.words());
            } else {
                TimedSynthesisResult synthesized;
                try {
                    synthesized = speech.synthesizeWithTimestamps(model, text, voice, rate);
                } catch (BusinessException business) {
                    throw business;
                } catch (RuntimeException failure) {
                    log.warn("配音合成失败 doc={} 页={} 句={}", docRef, page.index(), i, failure);
                    throw new BusinessException(
                            GlobalErrorCode.INTERNAL_SERVER_ERROR,
                            "%s第 %d 句配音失败：%s"
                                    .formatted(
                                            SdocMediaWriter.label(page),
                                            i + 1,
                                            failure.getMessage()));
                }
                var pcm = synthesized.pcm() == null ? new byte[0] : synthesized.pcm();
                if (pcm.length == 0) {
                    throw new BusinessException(
                            GlobalErrorCode.INTERNAL_SERVER_ERROR,
                            "%s第 %d 句配音失败：合成结果为空".formatted(SdocMediaWriter.label(page), i + 1));
                }
                var stored =
                        fileStorage.uploadFromBytes(
                                WavAudio.wrap(pcm),
                                "sdoc/narration/%s/%s.wav".formatted(docRef, hash),
                                AUDIO_MIME,
                                ownerId);
                var audio = new LinkedHashMap<String, Object>();
                audio.put("fileId", stored.fileId());
                audio.put("hash", hash);
                audio.put("durationMs", WavAudio.durationMs(pcm.length));
                cue.put("audio", audio);
                var words = new ArrayList<Map<String, Object>>();
                for (var word : synthesized.words()) {
                    words.add(
                            word(
                                    word.text(),
                                    word.beginIndex(),
                                    word.endIndex(),
                                    word.startMs(),
                                    word.endMs()));
                }
                sentence = new Sentence(cue, pcm, pauseMs, words);
            }
            hashParts.add(hash);
            // 末句之后的停顿是页尾停顿，不在整页 WAV 里，不计入整页音频哈希：只改页尾停顿时数字人不过期
            if (i < texts.size() - 1) {
                hashParts.add(pauseMs);
            }
            sentences.add(sentence);
            done[0]++;
        }
        if (sentences.isEmpty()) {
            return null;
        }
        var audioHash = NarrationText.hash(hashParts.toArray());
        var voiceData = new LinkedHashMap<String, Object>();
        voiceData.put("voice", voice);
        voiceData.put("rate", rate);
        voiceData.put("model", modelName);

        // 时间：startMs/endMs 累计，words 偏移为相对整页
        var cues = new ArrayList<Map<String, Object>>(sentences.size());
        var pieces = new ArrayList<WavAudio.Piece>(sentences.size());
        long offset = 0;
        for (var i = 0; i < sentences.size(); i++) {
            var sentence = sentences.get(i);
            var duration = WavAudio.durationMs(sentence.pcm().length);
            var cue = sentence.cue();
            cue.put("startMs", offset);
            cue.put("endMs", offset + duration);
            if (!sentence.words().isEmpty()) {
                var words = new ArrayList<Map<String, Object>>();
                for (var w : sentence.words()) {
                    words.add(
                            word(
                                    stringOf(w.get("text")),
                                    intOf(w.get("beginIndex")),
                                    intOf(w.get("endIndex")),
                                    offset + longOf(w.get("startMs")),
                                    offset + longOf(w.get("endMs"))));
                }
                cue.put("words", words);
            }
            cues.add(cue);
            pieces.add(new WavAudio.Piece(sentence.pcm(), sentence.pauseMs()));
            offset += duration + (i < sentences.size() - 1 ? sentence.pauseMs() : 0);
        }

        // 配音未变：整页音频沿用
        var oldAudio = TranscriptRunner.mapOf(data.get("audio"));
        if (!force
                && audioHash.equals(data.get("audioHash"))
                && oldAudio.get("id") != null
                && "audio".equals(data.get("timing"))) {
            return new PageAudio(
                    transcript, cues, stringOf(oldAudio.get("id")), audioHash, voiceData);
        }
        var pageWav = WavAudio.wrap(WavAudio.concat(pieces));
        var stored =
                fileStorage.uploadFromBytes(
                        pageWav,
                        "sdoc/narration/%s/page-%s.wav".formatted(docRef, audioHash),
                        AUDIO_MIME,
                        ownerId);
        return new PageAudio(
                transcript, cues, String.valueOf(stored.fileId()), audioHash, voiceData);
    }

    /** 写配音结果；数字人依据的整页音频变了则标过期。 */
    static Map<String, Object> applyAudio(Map<String, Object> data, PageAudio audio) {
        data.put("cues", audio.cues());
        var ref = new LinkedHashMap<String, Object>();
        ref.put("source", "sys.file");
        ref.put("id", audio.fileId());
        ref.put("hint", Map.of("mediaType", "audio"));
        data.put("audio", ref);
        data.put("audioHash", audio.audioHash());
        data.put("voice", audio.voice());
        data.put("timing", "audio");
        // 重新配音后音频与停顿一致，去掉「配音待更新」（AAF-145）
        data.remove(PresentationPages.AUDIO_STALE);
        if (data.get("avatar") instanceof Map<?, ?> avatar
                && !audio.audioHash().equals(avatar.get("audioHash"))) {
            var copy = PresentationPages.copy(avatar);
            copy.put("stale", Boolean.TRUE);
            data.put("avatar", copy);
        }
        return data;
    }

    /** 复用的句子音频。 */
    private record Reused(byte[] pcm, List<Map<String, Object>> words) {}

    /**
     * 旧 cue 的句子音频 hash 相同时读出复用；words 由相对整页换算回相对本句（仅当旧时间来自音频）。
     *
     * @return 复用结果；不可复用（无音频、hash 不同、文件读取失败）时为空
     */
    private Reused reuse(Map<String, Object> old, String hash, Map<String, Object> data) {
        if (!sameSentenceAudio(old, hash)) {
            return null;
        }
        var fileId = (Number) ((Map<?, ?>) old.get("audio")).get("fileId");
        byte[] pcm;
        try {
            var stored = fileStorage.get(fileId.longValue());
            try (var stream = fileStorage.openByKey(stored.key())) {
                pcm = WavAudio.pcmOf(stream.readAllBytes());
            }
        } catch (IOException | RuntimeException unreadable) {
            log.warn("句子音频不可复用，重新合成 fileId={}: {}", fileId, unreadable.getMessage());
            return null;
        }
        var words = new ArrayList<Map<String, Object>>();
        if ("audio".equals(data.get("timing")) && old.get("words") instanceof List<?> list) {
            var start = longOf(old.get("startMs"));
            for (var item : list) {
                if (item instanceof Map<?, ?> w) {
                    words.add(
                            word(
                                    stringOf(w.get("text")),
                                    intOf(w.get("beginIndex")),
                                    intOf(w.get("endIndex")),
                                    longOf(w.get("startMs")) - start,
                                    longOf(w.get("endMs")) - start));
                }
            }
        }
        return new Reused(pcm, words);
    }

    /** 旧 cue 的句子音频可按 hash 复用：有句子音频、hash 相同且为平台文件（预估 {@link CourseEstimate} 同一规则；文件能否读出在复用时才知道）。 */
    static boolean sameSentenceAudio(Map<String, Object> old, String hash) {
        return old != null
                && old.get("audio") instanceof Map<?, ?> audio
                && hash.equals(audio.get("hash"))
                && audio.get("fileId") instanceof Number;
    }

    /** 第一个未用的同文本旧 cue；没有时为空。 */
    static Map<String, Object> matchCue(
            List<Map<String, Object>> oldCues, boolean[] used, String text) {
        for (var i = 0; i < oldCues.size(); i++) {
            if (!used[i] && text.equals(stringOf(oldCues.get(i).get("text")))) {
                used[i] = true;
                return oldCues.get(i);
            }
        }
        return null;
    }

    private static Map<String, Object> word(
            String text, int beginIndex, int endIndex, long startMs, long endMs) {
        var word = new LinkedHashMap<String, Object>();
        word.put("text", text);
        word.put("beginIndex", beginIndex);
        word.put("endIndex", endIndex);
        word.put("startMs", startMs);
        word.put("endMs", endMs);
        return word;
    }

    private static String firstNonBlank(String... values) {
        for (var value : values) {
            if (value != null && !value.isBlank()) {
                return value.trim();
            }
        }
        return null;
    }

    private static long longOf(Object value) {
        return value instanceof Number number ? number.longValue() : 0;
    }

    private static int intOf(Object value) {
        return value instanceof Number number ? number.intValue() : 0;
    }

    private static String stringOf(Object value) {
        return value == null ? "" : value.toString();
    }
}
