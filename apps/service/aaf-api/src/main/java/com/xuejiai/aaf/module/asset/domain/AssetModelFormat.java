package com.xuejiai.aaf.module.asset.domain;

import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 3D 模型文件格式与规范化 MIME。
 *
 * <p>资产存储与文件响应统一使用此映射；知识库不再持有模型 MIME 映射。
 */
public enum AssetModelFormat {
    GLB("glb", "model/gltf-binary"),
    GLTF("gltf", "model/gltf+json");

    private static final Set<String> CONTENT_TYPES =
            Arrays.stream(values())
                    .map(AssetModelFormat::contentType)
                    .collect(Collectors.toUnmodifiableSet());

    private final String extension;
    private final String contentType;

    AssetModelFormat(String extension, String contentType) {
        this.extension = extension;
        this.contentType = contentType;
    }

    /** 小写文件扩展名，与知识库派生文档的 file_type 一致。 */
    public String extension() {
        return extension;
    }

    /** 规范化 MIME。 */
    public String contentType() {
        return contentType;
    }

    /** 按扩展名（不含点，大小写不敏感）识别格式；非模型扩展名返回空。 */
    public static Optional<AssetModelFormat> fromExtension(String extension) {
        if (extension == null || extension.isBlank()) {
            return Optional.empty();
        }
        var normalized = extension.trim().toLowerCase(Locale.ROOT);
        return Arrays.stream(values())
                .filter(format -> format.extension.equals(normalized))
                .findFirst();
    }

    /** 按文件名末尾扩展名识别格式；无扩展名或非模型扩展名返回空。 */
    public static Optional<AssetModelFormat> fromFileName(String fileName) {
        if (fileName == null) {
            return Optional.empty();
        }
        var dot = fileName.lastIndexOf('.');
        return dot < 0 ? Optional.empty() : fromExtension(fileName.substring(dot + 1));
    }

    /** 按规范化 MIME 识别格式（大小写不敏感）；非模型 MIME 返回空。 */
    public static Optional<AssetModelFormat> fromContentType(String contentType) {
        if (contentType == null || contentType.isBlank()) {
            return Optional.empty();
        }
        var normalized = contentType.trim().toLowerCase(Locale.ROOT);
        return Arrays.stream(values())
                .filter(format -> format.contentType.equals(normalized))
                .findFirst();
    }

    /** 全部规范化 MIME。 */
    public static Set<String> contentTypes() {
        return CONTENT_TYPES;
    }
}
