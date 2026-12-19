package com.xuejiai.aaf.module.sdoc.media;

import java.util.ArrayList;
import java.util.List;

/**
 * 数字人视频按句边界切段（AAF-144 #14404）：供应商单段音频须短于 20 秒，整页音频超过上限时在句子之间切开，每段单独生成，不拼接视频。
 *
 * <p>段从某句的起点开始，到下一段第一句的起点结束（句后停顿归入前一段）；最后一段到整页音频结束。单句本身超过上限时无法切分。
 */
final class AvatarSegments {

    private AvatarSegments() {}

    /**
     * 一段。
     *
     * @param startMs 在整页音频中的起点
     * @param endMs 终点（不含）
     */
    record Segment(long startMs, long endMs) {

        long durationMs() {
            return endMs - startMs;
        }
    }

    /** 单句超过上限。 */
    static final class SentenceTooLongException extends RuntimeException {

        private final int sentenceIndex;

        SentenceTooLongException(int sentenceIndex) {
            super("第 " + (sentenceIndex + 1) + " 句过长");
            this.sentenceIndex = sentenceIndex;
        }

        int sentenceIndex() {
            return sentenceIndex;
        }
    }

    /**
     * 切段。
     *
     * @param cueStarts 各句在整页音频中的起点（升序）
     * @param totalMs 整页音频时长
     * @param maxMs 单段上限
     * @return 各段，首段从 0 开始；没有句子时整页为一段
     * @throws SentenceTooLongException 某句（含其后停顿）超过上限
     */
    static List<Segment> plan(List<Long> cueStarts, long totalMs, long maxMs) {
        var segments = new ArrayList<Segment>();
        if (totalMs <= 0) {
            return segments;
        }
        if (cueStarts.isEmpty() || totalMs <= maxMs) {
            segments.add(new Segment(0, totalMs));
            return segments;
        }
        // 句子边界：每句起点（第一句起点视为 0），最后补整页终点
        var bounds = new ArrayList<Long>(cueStarts.size() + 1);
        bounds.add(0L);
        for (var i = 1; i < cueStarts.size(); i++) {
            bounds.add(Math.min(totalMs, Math.max(bounds.getLast(), cueStarts.get(i))));
        }
        bounds.add(totalMs);
        var start = 0L;
        var last = 0L;
        for (var i = 1; i < bounds.size(); i++) {
            var bound = bounds.get(i);
            if (bound - bounds.get(i - 1) > maxMs) {
                throw new SentenceTooLongException(i - 1);
            }
            if (bound - start > maxMs) {
                segments.add(new Segment(start, last));
                start = last;
            }
            last = bound;
        }
        if (last > start) {
            segments.add(new Segment(start, last));
        }
        return segments;
    }
}
