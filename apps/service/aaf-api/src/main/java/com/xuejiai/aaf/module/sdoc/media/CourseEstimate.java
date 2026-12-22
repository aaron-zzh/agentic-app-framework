package com.xuejiai.aaf.module.sdoc.media;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.IntUnaryOperator;
import java.util.function.ToLongFunction;

/**
 * 「生成课程」的扣费前预估（AAF-144 #14419）：所给页配音与数字人的预计时长与积分，计价与实际结算同源、同取整。
 *
 * <p>每页（讲稿为空的页不计）：
 *
 * <ul>
 *   <li>配音：已有有效整页配音（{@code timing = audio}、有音频与 audioHash）的页不再计费，时长取实际音频（各句 endMs
 *       的最大值）；否则按句计费（配音逐句调用 TTS、逐句结算，每句由 {@code sentenceCredits} 给出），时长按 {@link
 *       NarrationText#estimateSeconds}（语速见 {@link ReviewState#rate}）。
 *   <li>数字人：课程设定未开启数字人（{@link
 *       CourseSettings#avatarOn}，默认关闭）时都不计；数字人视频与当前配音一致且未过期的页不计；否则按配音时长切段（{@link
 *       AvatarSegments#plan}，与生成时一致），每段按 {@code ceil(毫秒 / 1000)} 秒（至少 1 秒）由 {@code segmentCredits}
 *       计价后相加；单句过长无法按句切段时按上限均分估算。
 *   <li>配音待更新（{@code audioStale}，AAF-145）的页：配音按重新拼接计（{@link #reassemble}），数字人必然过期，按新时长计。
 * </ul>
 *
 * <p>预估按讲稿估算，未计句间停顿；配音按句复用已有句子音频的部分也按需合成计入，结果偏保守。
 */
final class CourseEstimate {

    private CourseEstimate() {}

    /**
     * 预估结果。
     *
     * @param pages 计入的页数（有讲稿的页）
     * @param narrationSeconds 配音总时长（秒，四舍五入）
     * @param avatarSeconds 需生成数字人的总时长（秒，四舍五入）
     * @param credits 预计积分（配音 + 数字人）
     */
    record Result(int pages, long narrationSeconds, long avatarSeconds, long credits) {}

    /**
     * @param pages 要生成的页（「生成课程」已按审核门控筛过；「更新配音与数字人」不筛）
     * @param sentenceCredits 一句配音的积分（与 TTS 预检、结算同一公式）
     * @param segmentCredits 一段数字人视频按秒的积分
     * @param maxSegmentMs 数字人单段音频上限
     * @param modelName 配音模型名（句子 hash 的一部分，判断句子音频能否复用）
     * @param defaultVoice 系统默认音色（同配音执行器的音色兜底）
     */
    static Result estimate(
            List<PresentationPages.Page> pages,
            CourseSettings course,
            ToLongFunction<String> sentenceCredits,
            IntUnaryOperator segmentCredits,
            long maxSegmentMs,
            String modelName,
            String defaultVoice) {
        var counted = 0;
        long narrationMs = 0;
        long avatarMs = 0;
        long credits = 0;
        for (var page : pages) {
            var data = page.narration();
            var transcript = stringOf(data.get("transcript"));
            if (transcript.isBlank()) {
                continue;
            }
            counted++;
            var audioHash = stringOf(data.get("audioHash"));
            var hasAudio =
                    "audio".equals(data.get("timing"))
                            && TranscriptRunner.mapOf(data.get("audio")).get("id") != null
                            && !audioHash.isBlank();
            var stale = PresentationPages.audioStale(data);
            List<Long> starts;
            long pageMs;
            if (stale) {
                // 配音待更新（AAF-145）：重新拼接，句子音频都能复用时不计 TTS
                var reassembly =
                        reassemble(
                                data, transcript, course, sentenceCredits, modelName, defaultVoice);
                starts = reassembly.starts();
                pageMs = reassembly.pageMs();
                credits += reassembly.credits();
            } else if (hasAudio) {
                starts = new ArrayList<>();
                pageMs = 0;
                for (var cue : TranscriptRunner.listOf(data.get("cues"))) {
                    starts.add(longOf(cue.get("startMs")));
                    pageMs = Math.max(pageMs, longOf(cue.get("endMs")));
                }
            } else {
                var rate = ReviewState.rate(data, course);
                starts = new ArrayList<>();
                pageMs = 0;
                for (var sentence : NarrationText.splitSentences(transcript)) {
                    starts.add(pageMs);
                    pageMs += Math.round(NarrationText.estimateSeconds(sentence, rate) * 1000);
                    credits += sentenceCredits.applyAsLong(sentence);
                }
            }
            narrationMs += pageMs;
            var avatar = TranscriptRunner.mapOf(data.get("avatar"));
            var avatarDone =
                    !stale
                            && hasAudio
                            && audioHash.equals(avatar.get("audioHash"))
                            && !Boolean.TRUE.equals(avatar.get("stale"))
                            && avatar.get("segments") instanceof List<?> segments
                            && !segments.isEmpty();
            if (!course.avatarOn() || avatarDone || pageMs <= 0) {
                continue;
            }
            avatarMs += pageMs;
            for (var segmentMs : segmentDurations(starts, pageMs, maxSegmentMs)) {
                credits += segmentCredits.applyAsInt(billedSeconds(segmentMs));
            }
        }
        return new Result(
                counted, Math.round(narrationMs / 1000.0), Math.round(avatarMs / 1000.0), credits);
    }

    /** 配音待更新页的重新拼接结果：各句起点、整页音频时长（不含页尾停顿）、配音积分。 */
    record Reassembly(List<Long> starts, long pageMs, long credits) {}

    /**
     * 配音待更新页（{@code audioStale}，AAF-145）的重新拼接，同 {@link NarrationRunner}：音色取课程设定、本页已有的
     * voice、系统默认，语速取课程设定、本页已有的、1.0；逐句按同文本匹配旧 cue（{@link NarrationRunner#matchCue}），句子 hash
     * 相同即可复用（{@link NarrationRunner#sameSentenceAudio}）。都能复用时配音积分为
     * 0，否则逐句计价（同未配音页）。时长：可复用的句取原句音频时长，其余按字数估算；句间加停顿（{@code pauseMs}，默认 {@value
     * NarrationRunner#DEFAULT_PAUSE_MS}），末句停顿不在音频中、不计。
     */
    static Reassembly reassemble(
            Map<String, Object> data,
            String transcript,
            CourseSettings course,
            ToLongFunction<String> sentenceCredits,
            String modelName,
            String defaultVoice) {
        var oldVoice = TranscriptRunner.mapOf(data.get("voice"));
        var voice = firstNonBlank(course.voice(), stringOf(oldVoice.get("voice")), defaultVoice);
        double rate =
                course.rate() != null
                        ? course.rate()
                        : oldVoice.get("rate") instanceof Number oldRate
                                ? oldRate.doubleValue()
                                : CourseSettings.DEFAULT_RATE;
        var oldCues = TranscriptRunner.listOf(data.get("cues"));
        var used = new boolean[oldCues.size()];
        var texts = NarrationText.splitSentences(transcript);
        var starts = new ArrayList<Long>(texts.size());
        var allReusable = true;
        long perSentence = 0;
        long offset = 0;
        for (var i = 0; i < texts.size(); i++) {
            var text = texts.get(i);
            var old = NarrationRunner.matchCue(oldCues, used, text);
            var hash = NarrationText.hash(text, voice, rate, modelName);
            long duration;
            if (NarrationRunner.sameSentenceAudio(old, hash)) {
                duration = sentenceMs(old);
            } else {
                allReusable = false;
                duration = Math.round(NarrationText.estimateSeconds(text, rate) * 1000);
            }
            perSentence += sentenceCredits.applyAsLong(text);
            starts.add(offset);
            offset += duration;
            if (i < texts.size() - 1) {
                offset +=
                        old != null && old.get("pauseMs") instanceof Number pause
                                ? pause.longValue()
                                : NarrationRunner.DEFAULT_PAUSE_MS;
            }
        }
        return new Reassembly(starts, offset, allReusable ? 0 : perSentence);
    }

    /** 可复用句子的音频时长：句子音频的 durationMs，没有时取原 cue 的 endMs − startMs。 */
    private static long sentenceMs(Map<String, Object> cue) {
        if (cue.get("audio") instanceof Map<?, ?> audio
                && audio.get("durationMs") instanceof Number duration) {
            return duration.longValue();
        }
        return Math.max(0, longOf(cue.get("endMs")) - longOf(cue.get("startMs")));
    }

    private static String firstNonBlank(String... values) {
        for (var value : values) {
            if (value != null && !value.isBlank()) {
                return value.trim();
            }
        }
        return null;
    }

    /** 各段时长：按句切段（同生成）；单句过长时按上限均分。 */
    static List<Long> segmentDurations(List<Long> starts, long totalMs, long maxMs) {
        try {
            return AvatarSegments.plan(starts, totalMs, maxMs).stream()
                    .map(AvatarSegments.Segment::durationMs)
                    .toList();
        } catch (AvatarSegments.SentenceTooLongException tooLong) {
            var count = (int) Math.ceil(totalMs / (double) maxMs);
            var durations = new ArrayList<Long>(count);
            var left = totalMs;
            for (var i = count; i > 0; i--) {
                var part = (long) Math.ceil(left / (double) i);
                durations.add(part);
                left -= part;
            }
            return durations;
        }
    }

    /** 数字人一段的计费秒数：向上取整，至少 1 秒（与 AvatarRunner 结算一致）。 */
    static int billedSeconds(long ms) {
        return (int) Math.max(1, Math.ceil(ms / 1000.0));
    }

    private static long longOf(Object value) {
        return value instanceof Number number ? number.longValue() : 0;
    }

    private static String stringOf(Object value) {
        return value == null ? "" : value.toString();
    }
}
