package com.xuejiai.aaf.framework.intelligent.ai.speech;

import java.util.List;
import java.util.Map;

import com.xuejiai.aaf.framework.intelligent.core.AiUsage;

/**
 * 带字级时间的 TTS 合成结果（AAF-144 配音）：PCM16 {@value SpeechService#REALTIME_TTS_SAMPLE_RATE}Hz 单声道音频与字级时间。
 *
 * <p>quotaType=TOKEN：inputTokens = 输入文本字符数，与 {@link SynthesisResult} 一致。
 *
 * @param pcm 裸 PCM 音频字节（无 WAV 头）
 * @param charCount 输入文本字符数（计费用）
 * @param words 字级时间，相对本段音频开始；音色不支持时为空
 */
public record TimedSynthesisResult(byte[] pcm, int charCount, List<Word> words) implements AiUsage {

    /**
     * 一个字或词。
     *
     * @param text 文本
     * @param beginIndex 在输入文本中的起始位置
     * @param endIndex 在输入文本中的结束位置（不含）
     * @param startMs 开始毫秒
     * @param endMs 结束毫秒
     */
    public record Word(String text, int beginIndex, int endIndex, long startMs, long endMs) {}

    /** 音频时长（毫秒），按 16 位单声道采样率换算。 */
    public long durationMs() {
        return pcm == null
                ? 0
                : (long) pcm.length * 1000 / (SpeechService.REALTIME_TTS_SAMPLE_RATE * 2L);
    }

    @Override
    public Map<String, Object> standardUsage() {
        return Map.of("inputTokens", (long) charCount, "outputTokens", 0L);
    }
}
