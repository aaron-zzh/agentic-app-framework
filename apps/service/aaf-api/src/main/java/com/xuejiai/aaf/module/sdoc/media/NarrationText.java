package com.xuejiai.aaf.module.sdoc.media;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 讲稿文本工具：分句、按字数估算句子时间、哈希。
 *
 * <p>分句与估算移植自前端 {@code sense-ui/core/timeline/paged-timeline.ts} 的 {@code splitSentences} / {@code
 * estimateCues}，两端结果须一致：按句号、问号、叹号、分号（含半角）之后与换行分句，去掉空句；每秒 4 字、每句至少 1.5 秒。
 */
final class NarrationText {

    static final int CHARS_PER_SECOND = 4;
    static final int MIN_CUE_MS = 1500;

    /** 每字朗读毫秒数（= 1000 / {@link #CHARS_PER_SECOND}），与导出按字数估算的静音时长同值。 */
    static final long MS_PER_CHAR = 250;

    /** 与前端 {@code /(?<=[。！？!?；;])|\n+/} 一致。 */
    private static final Pattern SENTENCE_END = Pattern.compile("(?<=[。！？!?；;])|\\n+");

    private NarrationText() {}

    /** 分句，去掉首尾空白与空句。 */
    static List<String> splitSentences(String transcript) {
        if (transcript == null || transcript.isEmpty()) {
            return List.of();
        }
        return Arrays.stream(SENTENCE_END.split(transcript, -1))
                .map(String::strip)
                .filter(sentence -> !sentence.isEmpty())
                .toList();
    }

    /**
     * 按字数估算句子时间。
     *
     * @param idPrefix 句子 id 前缀，保证全文档唯一；句子 id 为 {@code {idPrefix}-c{序号}}
     * @return 句子：{@code {id, text, startMs, endMs}}
     */
    static List<Map<String, Object>> estimateCues(String transcript, String idPrefix) {
        var cues = new ArrayList<Map<String, Object>>();
        long offset = 0;
        var sentences = splitSentences(transcript);
        for (var i = 0; i < sentences.size(); i++) {
            var text = sentences.get(i);
            var duration =
                    Math.max(MIN_CUE_MS, Math.round(text.length() * 1000.0 / CHARS_PER_SECOND));
            var cue = new LinkedHashMap<String, Object>();
            cue.put("id", idPrefix + "-c" + (i + 1));
            cue.put("text", text);
            cue.put("startMs", offset);
            cue.put("endMs", offset + duration);
            cues.add(cue);
            offset += duration;
        }
        return cues;
    }

    /** 多段文本的 SHA-256（十六进制，前 32 位）；各段之间以 \u0000 分隔，避免拼接歧义。 */
    static String hash(Object... parts) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            for (var part : parts) {
                digest.update(String.valueOf(part).getBytes(StandardCharsets.UTF_8));
                digest.update((byte) 0);
            }
            return HexFormat.of().formatHex(digest.digest()).substring(0, 32);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    /**
     * 讲稿哈希（AAF-144 #14416，审核通过绑定的讲稿版本）：讲稿按 JS {@code String.prototype.trim()} 去首尾空白后，UTF-8 字节的
     * SHA-256，小写十六进制完整 64 位；空讲稿按空串计算。与前端 {@code presentation/review.ts} 的 {@code transcriptHash}
     * 一致。
     */
    static String transcriptHash(String transcript) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of()
                    .formatHex(
                            digest.digest(
                                    jsTrim(transcript == null ? "" : transcript)
                                            .getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    /**
     * 按讲稿字数估算朗读秒数（AAF-144 #14416）：非空白字符数（按码点）× {@value #MS_PER_CHAR} 毫秒 ÷ 语速 ÷ 1000；语速不是正数时按
     * 1.0。与前端 {@code presentation/review.ts} 的 {@code estimateSeconds} 一致。
     */
    static double estimateSeconds(String transcript, double rate) {
        if (transcript == null || transcript.isEmpty()) {
            return 0;
        }
        var chars = transcript.codePoints().filter(c -> !isJsWhitespace(c)).count();
        var effectiveRate = rate > 0 && Double.isFinite(rate) ? rate : 1.0;
        return chars * MS_PER_CHAR / effectiveRate / 1000.0;
    }

    /** 与 JS {@code trim()} 一致地去掉首尾空白（Java 的 trim / strip 覆盖的字符与 JS 不同）。 */
    static String jsTrim(String value) {
        var start = 0;
        var end = value.length();
        while (start < end && isJsWhitespace(value.charAt(start))) {
            start++;
        }
        while (end > start && isJsWhitespace(value.charAt(end - 1))) {
            end--;
        }
        return value.substring(start, end);
    }

    /** JS 正则 {@code \s} 与 {@code trim()} 的空白：WhiteSpace（含 Zs 类、U+00A0、U+FEFF）与行终止符。 */
    static boolean isJsWhitespace(int c) {
        return switch (c) {
            case '\t',
                    '\n',
                    0x0B,
                    '\f',
                    '\r',
                    ' ',
                    0xA0,
                    0x1680,
                    0x2028,
                    0x2029,
                    0x202F,
                    0x205F,
                    0x3000,
                    0xFEFF ->
                    true;
            default -> c >= 0x2000 && c <= 0x200A;
        };
    }

    /** 字节内容的哈希。 */
    static String hashBytes(byte[] bytes) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(bytes)).substring(0, 32);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
