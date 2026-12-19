package com.xuejiai.aaf.module.sdoc.imports;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import javax.imageio.ImageIO;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;

/**
 * 图片读取器：一张 PNG / JPEG / WEBP（不超过 10 MB）→ 一页，图片作整页背景。
 *
 * <p>只读文件头取像素尺寸，不解码整张图：PNG、JPEG 用 ImageIO 的读取器，WEBP 自行解析 RIFF 头（VP8 / VP8L / VP8X）。先校验魔数，
 * 扩展名与内容不符按无效图片处理。多张图片的顺序由提交时的文件顺序决定（前端默认按文件名自然排序）。
 */
@Component
@RequiredArgsConstructor
public class ImageDeckReader implements DeckReader {

    public static final String FORMAT = "image";
    static final long MAX_BYTES = 10L * 1024 * 1024;

    private static final Set<String> MIMES = Set.of("image/png", "image/jpeg", "image/webp");
    private static final Set<String> EXTENSIONS = Set.of("png", "jpg", "jpeg", "webp");

    private final FileStoragePort fileStorage;

    @Override
    public String format() {
        return FORMAT;
    }

    @Override
    public boolean accepts(String name, String mime) {
        if (mime != null && MIMES.contains(mime.toLowerCase(Locale.ROOT))) {
            return true;
        }
        var lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        var dot = lower.lastIndexOf('.');
        return dot >= 0 && EXTENSIONS.contains(lower.substring(dot + 1));
    }

    @Override
    public long maxBytes() {
        return MAX_BYTES;
    }

    @Override
    public Deck read(ImportFile file, Progress progress) {
        if (file.size() > MAX_BYTES) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, file.name() + " 超过 10 MB");
        }
        progress.report(0, 1, "读取 " + file.name());
        byte[] bytes;
        try (var in = fileStorage.openByKey(file.key())) {
            bytes = in.readNBytes((int) MAX_BYTES + 1);
        } catch (IOException e) {
            throw invalid(file);
        }
        if (bytes.length > MAX_BYTES) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, file.name() + " 超过 10 MB");
        }
        var size = measure(bytes);
        if (size == null || size[0] <= 0 || size[1] <= 0) {
            throw invalid(file);
        }
        var page =
                new Deck.Page(
                        null,
                        List.of(),
                        new Deck.ImageBackground(file.fileId(), size[0], size[1]),
                        null);
        progress.report(1, 1, "读取 " + file.name());
        return new Deck(
                file.baseName(),
                new Deck.Size(size[0], size[1]),
                null,
                null,
                List.of(page),
                List.of(),
                List.of(),
                List.of());
    }

    private static BusinessException invalid(ImportFile file) {
        return new BusinessException(GlobalErrorCode.BAD_REQUEST, file.name() + " 无法读取，可能不是有效的图片");
    }

    /** 按魔数识别格式并取尺寸；不是支持的图片时返回空。 */
    static int[] measure(byte[] bytes) {
        if (isPng(bytes) || isJpeg(bytes)) {
            return measureByImageIo(bytes);
        }
        if (isWebp(bytes)) {
            return measureWebp(bytes);
        }
        return null;
    }

    private static boolean isPng(byte[] b) {
        return b.length >= 8
                && (b[0] & 0xFF) == 0x89
                && b[1] == 'P'
                && b[2] == 'N'
                && b[3] == 'G'
                && b[4] == 0x0D
                && b[5] == 0x0A
                && b[6] == 0x1A
                && b[7] == 0x0A;
    }

    private static boolean isJpeg(byte[] b) {
        return b.length >= 3
                && (b[0] & 0xFF) == 0xFF
                && (b[1] & 0xFF) == 0xD8
                && (b[2] & 0xFF) == 0xFF;
    }

    private static boolean isWebp(byte[] b) {
        return b.length >= 16 && ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP");
    }

    private static boolean ascii(byte[] b, int offset, String text) {
        if (b.length < offset + text.length()) {
            return false;
        }
        for (var i = 0; i < text.length(); i++) {
            if (b[offset + i] != text.charAt(i)) {
                return false;
            }
        }
        return true;
    }

    /** ImageIO 只读头信息取尺寸，不解码像素。 */
    private static int[] measureByImageIo(byte[] bytes) {
        try (var stream = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            if (stream == null) {
                return null;
            }
            var readers = ImageIO.getImageReaders(stream);
            if (!readers.hasNext()) {
                return null;
            }
            var reader = readers.next();
            try {
                reader.setInput(stream, true, true);
                return new int[] {reader.getWidth(0), reader.getHeight(0)};
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    /** 解析 WEBP 的第一个块：VP8（有损）、VP8L（无损）或 VP8X（扩展，取画布尺寸）。 */
    static int[] measureWebp(byte[] b) {
        if (b.length < 30) {
            return null;
        }
        if (ascii(b, 12, "VP8 ")) {
            // 帧头：3 字节帧标记 + 起始码 9D 01 2A，随后 14 位宽、14 位高（小端）
            if ((b[23] & 0xFF) != 0x9D || (b[24] & 0xFF) != 0x01 || (b[25] & 0xFF) != 0x2A) {
                return null;
            }
            var width = ((b[26] & 0xFF) | (b[27] & 0xFF) << 8) & 0x3FFF;
            var height = ((b[28] & 0xFF) | (b[29] & 0xFF) << 8) & 0x3FFF;
            return new int[] {width, height};
        }
        if (ascii(b, 12, "VP8L")) {
            // 签名 0x2F，随后 14 位宽减一、14 位高减一
            if ((b[20] & 0xFF) != 0x2F) {
                return null;
            }
            var b0 = b[21] & 0xFF;
            var b1 = b[22] & 0xFF;
            var b2 = b[23] & 0xFF;
            var b3 = b[24] & 0xFF;
            var width = 1 + (b0 | (b1 & 0x3F) << 8);
            var height = 1 + ((b1 >> 6) | b2 << 2 | (b3 & 0x0F) << 10);
            return new int[] {width, height};
        }
        if (ascii(b, 12, "VP8X")) {
            // 4 字节标志后，24 位画布宽减一、24 位画布高减一（小端）
            var width = 1 + ((b[24] & 0xFF) | (b[25] & 0xFF) << 8 | (b[26] & 0xFF) << 16);
            var height = 1 + ((b[27] & 0xFF) | (b[28] & 0xFF) << 8 | (b[29] & 0xFF) << 16);
            return new int[] {width, height};
        }
        return null;
    }
}
