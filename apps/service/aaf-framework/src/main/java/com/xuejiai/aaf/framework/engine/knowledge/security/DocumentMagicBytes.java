package com.xuejiai.aaf.framework.engine.knowledge.security;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;

import com.xuejiai.aaf.common.util.JsonUtils;

/**
 * 文档魔数校验工具类——检测文件字节内容与声明的扩展名/MIME 是否一致。
 *
 * <p>覆盖 AAF 支持的文档格式：PDF、DOCX、Markdown、HTML、TXT，以及 glTF 2.0 模型（GLB、glTF）。纯文本容器（MD/HTML/TXT）没有固定魔数，
 * 校验退化为 UTF-8 可解码性检查；PDF/DOCX/GLB 有明确的二进制文件头，按魔数精确匹配；glTF 为 JSON，校验 {@code asset.version}。
 */
public final class DocumentMagicBytes {

    /** GLB 文件头长度：magic(4) + version(4) + length(4)，校验 GLB 只需读取这 12 字节。 */
    public static final int GLB_HEADER_LENGTH = 12;

    private static final byte[] PDF_MAGIC = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] ZIP_MAGIC = {0x50, 0x4b, 0x03, 0x04};
    private static final byte[] GLB_MAGIC = "glTF".getBytes(StandardCharsets.US_ASCII);
    private static final int GLB_VERSION = 2;
    private static final String GLTF_VERSION = "2.0";

    private static final Set<String> PLAIN_TEXT_EXTENSIONS =
            Set.of("md", "markdown", "html", "htm", "txt");

    private DocumentMagicBytes() {}

    /**
     * 校验文件内容是否与声明的扩展名一致。
     *
     * @param content 文件字节内容；glb 可只传前 {@link #GLB_HEADER_LENGTH} 字节，gltf 须传完整内容
     * @param extension 文件扩展名（不含点，小写或大写均可）
     * @return 一致返回 {@code true}；扩展名不受支持或内容不匹配返回 {@code false}
     */
    public static boolean matches(byte[] content, String extension) {
        if (content == null || extension == null) return false;
        var ext = extension.toLowerCase(Locale.ROOT);
        return switch (ext) {
            case "pdf" -> startsWith(content, PDF_MAGIC);
            case "docx" -> startsWith(content, ZIP_MAGIC);
            case "glb" -> isGlbHeader(content);
            case "gltf" -> isGltfJson(content);
            default -> PLAIN_TEXT_EXTENSIONS.contains(ext) && isUtf8Decodable(content);
        };
    }

    private static boolean startsWith(byte[] content, byte[] magic) {
        if (content.length < magic.length) return false;
        for (var i = 0; i < magic.length; i++) {
            if (content[i] != magic[i]) return false;
        }
        return true;
    }

    /** GLB 头：magic 为 "glTF"，随后的 uint32（小端）版本号为 2。 */
    private static boolean isGlbHeader(byte[] content) {
        if (content.length < GLB_HEADER_LENGTH || !startsWith(content, GLB_MAGIC)) return false;
        var version =
                (content[4] & 0xff)
                        | (content[5] & 0xff) << 8
                        | (content[6] & 0xff) << 16
                        | (content[7] & 0xff) << 24;
        return version == GLB_VERSION;
    }

    /** glTF：严格 UTF-8 JSON 对象，且 {@code asset.version} 为字符串 "2.0"。 */
    private static boolean isGltfJson(byte[] content) {
        if (!isUtf8Decodable(content)) return false;
        try {
            var root = JsonUtils.readTreeStrict(new String(content, StandardCharsets.UTF_8));
            if (root == null || !root.isObject()) return false;
            var version = root.path("asset").path("version");
            return version.isString() && GLTF_VERSION.equals(version.asString());
        } catch (IllegalArgumentException invalidJson) {
            return false;
        }
    }

    /** 纯文本容器没有魔数，用 UTF-8 严格解码是否失败作为一致性信号。 */
    private static boolean isUtf8Decodable(byte[] content) {
        try {
            StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(content));
            return true;
        } catch (java.nio.charset.CharacterCodingException failure) {
            return false;
        }
    }
}
