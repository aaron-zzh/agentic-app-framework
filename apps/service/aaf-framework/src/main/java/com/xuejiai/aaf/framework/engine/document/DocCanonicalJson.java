package com.xuejiai.aaf.framework.engine.document;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * 版本对象的规范化 JSON 与内容哈希。
 *
 * <p>输入为 Jackson 解析出的普通 Java 值（Map、List、String、Number、Boolean、null）。规则按 RFC 8785（JCS）：对象键按 UTF-16
 * 码元升序（即 {@link String#compareTo}）、无多余空白、字符串只转义引号、反斜杠与控制字符。
 *
 * <p>与 RFC 8785 的差异：数字未完整实现 ECMAScript Number 序列化。整数（Integer、Long、BigInteger）原样输出； 有限浮点数中取整值且绝对值小于
 * 1e21 的输出为整数写法（与 ECMAScript 一致），其余用 {@link Double#toString}（如 {@code 1.0E-7}，ECMAScript 为 {@code
 * 1e-7}）。哈希只在后端计算、只在后端比对，差异不影响去重的正确性；前端需要同算哈希时再补齐。
 */
public final class DocCanonicalJson {

    private static final HexFormat HEX = HexFormat.of();

    private DocCanonicalJson() {}

    /** 规范化序列化。 */
    public static String canonicalize(Object value) {
        var out = new StringBuilder(256);
        write(out, value);
        return out.toString();
    }

    /** SHA-256 原始 32 字节。 */
    public static byte[] sha256(String canonical) {
        try {
            return MessageDigest.getInstance("SHA-256")
                    .digest(canonical.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("JDK 缺少 SHA-256", e);
        }
    }

    /** 哈希的十六进制小写表示，Java 内部以它作键，入库时 decode 为 BYTEA。 */
    public static String hex(byte[] hash) {
        return HEX.formatHex(hash);
    }

    private static void write(StringBuilder out, Object value) {
        switch (value) {
            case null -> out.append("null");
            case String s -> writeString(out, s);
            case Boolean b -> out.append(b ? "true" : "false");
            case Integer i -> out.append(i.intValue());
            case Long l -> out.append(l.longValue());
            case Short s -> out.append(s.shortValue());
            case BigInteger bi -> out.append(bi);
            case BigDecimal bd -> writeDouble(out, bd.doubleValue());
            case Number n -> writeDouble(out, n.doubleValue());
            case Map<?, ?> map -> writeObject(out, map);
            case List<?> list -> writeArray(out, list);
            default ->
                    throw new IllegalArgumentException(
                            "不支持规范化的 JSON 值类型: " + value.getClass().getName());
        }
    }

    private static void writeObject(StringBuilder out, Map<?, ?> map) {
        var sorted = new TreeMap<String, Object>();
        map.forEach((key, val) -> sorted.put(String.valueOf(key), val));
        out.append('{');
        var first = true;
        for (var entry : sorted.entrySet()) {
            if (!first) {
                out.append(',');
            }
            first = false;
            writeString(out, entry.getKey());
            out.append(':');
            write(out, entry.getValue());
        }
        out.append('}');
    }

    private static void writeArray(StringBuilder out, List<?> list) {
        out.append('[');
        for (var i = 0; i < list.size(); i++) {
            if (i > 0) {
                out.append(',');
            }
            write(out, list.get(i));
        }
        out.append(']');
    }

    private static void writeDouble(StringBuilder out, double d) {
        if (Double.isNaN(d) || Double.isInfinite(d)) {
            throw new IllegalArgumentException("JSON 不允许 NaN 或无穷大");
        }
        if (d == Math.rint(d) && Math.abs(d) < 1e21) {
            // -0 按 ECMAScript 输出 0
            out.append(new BigDecimal(d).toBigInteger());
            return;
        }
        out.append(Double.toString(d));
    }

    private static void writeString(StringBuilder out, String s) {
        out.append('"');
        for (var i = 0; i < s.length(); i++) {
            var c = s.charAt(i);
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\b' -> out.append("\\b");
                case '\f' -> out.append("\\f");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> {
                    if (c < 0x20) {
                        out.append("\\u00")
                                .append(Character.forDigit(c >> 4, 16))
                                .append(Character.forDigit(c & 0xF, 16));
                    } else {
                        out.append(c);
                    }
                }
            }
        }
        out.append('"');
    }
}
