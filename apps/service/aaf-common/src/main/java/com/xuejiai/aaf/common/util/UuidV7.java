package com.xuejiai.aaf.common.util;

import java.security.SecureRandom;
import java.util.UUID;

/**
 * UUIDv7（RFC 9562）：前 48 位为 Unix 毫秒时间戳，按时间有序，其余为随机数。前端同规则实现见 webui {@code
 * features/sdoc/data/imported-docs.ts} 的 {@code newUuidV7}。
 *
 * <pre>{@code
 * UUID uid = UuidV7.next();
 * }</pre>
 */
public final class UuidV7 {

    private static final SecureRandom RANDOM = new SecureRandom();

    private UuidV7() {}

    public static UUID next() {
        var bytes = new byte[16];
        RANDOM.nextBytes(bytes);
        var millis = System.currentTimeMillis();
        for (var i = 0; i < 6; i++) {
            bytes[i] = (byte) (millis >>> (40 - 8 * i));
        }
        bytes[6] = (byte) ((bytes[6] & 0x0F) | 0x70); // 版本 7
        bytes[8] = (byte) ((bytes[8] & 0x3F) | 0x80); // RFC 变体
        long msb = 0;
        long lsb = 0;
        for (var i = 0; i < 8; i++) {
            msb = (msb << 8) | (bytes[i] & 0xFF);
            lsb = (lsb << 8) | (bytes[i + 8] & 0xFF);
        }
        return new UUID(msb, lsb);
    }
}
