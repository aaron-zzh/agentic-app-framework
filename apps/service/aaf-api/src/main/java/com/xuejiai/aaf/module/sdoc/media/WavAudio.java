package com.xuejiai.aaf.module.sdoc.media;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.List;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

/**
 * WAV 工具：PCM16 16 kHz 单声道（与前端、实时 TTS 一致）的封装、解析、静音与拼接。
 *
 * <p>句子音频与整页音频都存为这一格式的 WAV 平台文件，拼接时直接按字节接 PCM，无需重采样。
 */
final class WavAudio {

    static final int SAMPLE_RATE = 16_000;
    static final int CHANNELS = 1;
    static final int BITS = 16;
    static final int BYTES_PER_MS = SAMPLE_RATE * CHANNELS * BITS / 8 / 1000;
    private static final int HEADER_BYTES = 44;

    private WavAudio() {}

    /** 给裸 PCM 加 44 字节 WAV 头。 */
    static byte[] wrap(byte[] pcm) {
        var buffer = ByteBuffer.allocate(HEADER_BYTES + pcm.length).order(ByteOrder.LITTLE_ENDIAN);
        buffer.put("RIFF".getBytes(StandardCharsets.US_ASCII));
        buffer.putInt(36 + pcm.length);
        buffer.put("WAVE".getBytes(StandardCharsets.US_ASCII));
        buffer.put("fmt ".getBytes(StandardCharsets.US_ASCII));
        buffer.putInt(16);
        buffer.putShort((short) 1);
        buffer.putShort((short) CHANNELS);
        buffer.putInt(SAMPLE_RATE);
        buffer.putInt(SAMPLE_RATE * CHANNELS * BITS / 8);
        buffer.putShort((short) (CHANNELS * BITS / 8));
        buffer.putShort((short) BITS);
        buffer.put("data".getBytes(StandardCharsets.US_ASCII));
        buffer.putInt(pcm.length);
        buffer.put(pcm);
        return buffer.array();
    }

    /**
     * 取出 WAV 的 PCM 数据：按块查找 {@code data}；须为 PCM16 16 kHz 单声道。
     *
     * @throws BusinessException 不是该格式的 WAV
     */
    static byte[] pcmOf(byte[] wav) {
        if (wav == null
                || wav.length < 12
                || !"RIFF".equals(new String(wav, 0, 4, StandardCharsets.US_ASCII))
                || !"WAVE".equals(new String(wav, 8, 4, StandardCharsets.US_ASCII))) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "句子音频不是 WAV 文件");
        }
        var buffer = ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN);
        var position = 12;
        var formatOk = false;
        while (position + 8 <= wav.length) {
            var id = new String(wav, position, 4, StandardCharsets.US_ASCII);
            var size = buffer.getInt(position + 4);
            var body = position + 8;
            if (size < 0 || body + size > wav.length) {
                size = wav.length - body;
            }
            if ("fmt ".equals(id) && size >= 16) {
                formatOk =
                        buffer.getShort(body) == 1
                                && buffer.getShort(body + 2) == CHANNELS
                                && buffer.getInt(body + 4) == SAMPLE_RATE
                                && buffer.getShort(body + 14) == BITS;
            } else if ("data".equals(id)) {
                if (!formatOk) {
                    throw new BusinessException(
                            GlobalErrorCode.BAD_REQUEST, "句子音频须为 16 kHz 单声道 16 位 WAV");
                }
                var pcm = new byte[size];
                System.arraycopy(wav, body, pcm, 0, size);
                return pcm;
            }
            position = body + size + (size & 1);
        }
        throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "句子音频缺少数据块");
    }

    /** PCM 时长（毫秒）。 */
    static long durationMs(int pcmBytes) {
        return pcmBytes / BYTES_PER_MS;
    }

    /** 指定毫秒的静音 PCM。 */
    static byte[] silence(long ms) {
        return new byte[(int) Math.max(0, ms) * BYTES_PER_MS];
    }

    /**
     * 拼接句子 PCM，句后插入停顿静音（最后一句之后不插）。
     *
     * @param pieces 依次为每句的 PCM 与其后的停顿毫秒
     * @return 拼接后的 PCM
     */
    static byte[] concat(List<Piece> pieces) {
        var out = new ByteArrayOutputStream();
        for (var i = 0; i < pieces.size(); i++) {
            var piece = pieces.get(i);
            out.writeBytes(piece.pcm());
            if (i < pieces.size() - 1) {
                out.writeBytes(silence(piece.pauseMs()));
            }
        }
        return out.toByteArray();
    }

    /** 截取 PCM 的 [startMs, endMs)，按采样对齐。 */
    static byte[] slice(byte[] pcm, long startMs, long endMs) {
        var from = (int) Math.min(pcm.length, Math.max(0, startMs) * BYTES_PER_MS);
        var to = (int) Math.min(pcm.length, Math.max(startMs, endMs) * BYTES_PER_MS);
        var out = new byte[Math.max(0, to - from)];
        System.arraycopy(pcm, from, out, 0, out.length);
        return out;
    }

    /**
     * 一句的音频与其后的停顿。
     *
     * @param pcm PCM 数据
     * @param pauseMs 之后的停顿毫秒
     */
    record Piece(byte[] pcm, long pauseMs) {}
}
