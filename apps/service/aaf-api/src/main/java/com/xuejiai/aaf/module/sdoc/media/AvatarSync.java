package com.xuejiai.aaf.module.sdoc.media;

/**
 * 数字人视频与配音的时间偏移（AAF-144）：wan2.2-s2v 返回的视频会裁掉输入音频开头的一小段（实测约 0.19 秒），口型整体比配音早。
 *
 * <p>把送去的配音与视频自带的音轨都按 10 毫秒一帧取响度包络、标准化，在 ±{@link #MAX_OFFSET_MS} 内做互相关，相关最高的位移即偏移。 两路都是 16 kHz 单声道
 * 16 位小端 PCM（见 {@link WavAudio}）。相关太弱（如视频无声）时返回 0。
 *
 * <p>偏移为正：视频比配音早 offsetMs，视频第 0 秒对应配音第 offsetMs 毫秒，播放与导出时视频要推迟 offsetMs 开始；为负则相反。
 */
public final class AvatarSync {

    /** 搜索范围。 */
    static final int MAX_OFFSET_MS = 500;

    private static final int FRAME_MS = 10;
    private static final int SAMPLES_PER_FRAME = WavAudio.SAMPLE_RATE / 1000 * FRAME_MS;

    /** 标准化后的相关系数低于此值视为对不上，不做补偿。 */
    private static final double MIN_CORRELATION = 0.3;

    /**
     * 画面提前量：声音对声音测出的偏移不含画面量化——视频仅 16 fps，每个口型保持到下一帧（最长 62.5 毫秒），成片再取 30 fps，
     * 口型平均比理论晚一些；人对声音先于口型也更敏感。实际推迟量少推这么多，样片对比 180 毫秒（实测 190）最顺。
     */
    static final int LIP_LEAD_MS = 10;

    private AvatarSync() {}

    /**
     * 播放与导出时视频实际推迟的毫秒数：实测偏移减去 {@link #LIP_LEAD_MS}；实测为 0（无法判断）时不补偿。
     *
     * @param measuredMs {@link #offsetMs} 的结果
     */
    public static int delayMs(int measuredMs) {
        return measuredMs == 0 ? 0 : measuredMs - LIP_LEAD_MS;
    }

    /**
     * 估算视频相对配音的偏移。
     *
     * @param source 送去生成的配音 PCM
     * @param clip 视频音轨解出的 PCM
     * @return 偏移毫秒（10 毫秒精度）；无法判断时为 0
     */
    public static int offsetMs(byte[] source, byte[] clip) {
        var a = normalized(envelope(source));
        var b = normalized(envelope(clip));
        if (a == null || b == null) {
            return 0;
        }
        var maxLag = MAX_OFFSET_MS / FRAME_MS;
        var bestLag = 0;
        var best = Double.NEGATIVE_INFINITY;
        for (var lag = -maxLag; lag <= maxLag; lag++) {
            // 配音第 i 帧对应视频第 i - lag 帧
            double sum = 0;
            var count = 0;
            for (var i = Math.max(0, lag); i < a.length && i - lag < b.length; i++) {
                sum += a[i] * b[i - lag];
                count++;
            }
            if (count < maxLag) {
                continue;
            }
            var score = sum / count;
            if (score > best) {
                best = score;
                bestLag = lag;
            }
        }
        return best < MIN_CORRELATION ? 0 : bestLag * FRAME_MS;
    }

    /** 每 10 毫秒的均方根响度。 */
    static double[] envelope(byte[] pcm) {
        if (pcm == null) {
            return new double[0];
        }
        var samples = pcm.length / 2;
        var frames = samples / SAMPLES_PER_FRAME;
        var out = new double[frames];
        for (var f = 0; f < frames; f++) {
            double sum = 0;
            for (var s = 0; s < SAMPLES_PER_FRAME; s++) {
                var index = (f * SAMPLES_PER_FRAME + s) * 2;
                var value = (short) ((pcm[index] & 0xff) | (pcm[index + 1] << 8));
                sum += (double) value * value;
            }
            out[f] = Math.sqrt(sum / SAMPLES_PER_FRAME);
        }
        return out;
    }

    /** 减均值、除标准差；太短或全静音时为空。 */
    private static double[] normalized(double[] values) {
        if (values.length < 2 * MAX_OFFSET_MS / FRAME_MS) {
            return null;
        }
        double mean = 0;
        for (var v : values) {
            mean += v;
        }
        mean /= values.length;
        double variance = 0;
        for (var v : values) {
            variance += (v - mean) * (v - mean);
        }
        var std = Math.sqrt(variance / values.length);
        if (std < 1e-6) {
            return null;
        }
        var out = new double[values.length];
        for (var i = 0; i < values.length; i++) {
            out[i] = (values[i] - mean) / std;
        }
        return out;
    }
}
