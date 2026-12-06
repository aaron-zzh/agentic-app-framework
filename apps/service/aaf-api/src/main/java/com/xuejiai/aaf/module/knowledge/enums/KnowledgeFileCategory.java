package com.xuejiai.aaf.module.knowledge.enums;

import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * 知识库文档文件大类，用于列表服务端筛选（AAF-131）。
 *
 * <p>按 {@code file_type} 划分：{@link #MODEL_3D} 为 glTF 模型（glb、gltf），{@link #DOCUMENT} 为其余类型。
 */
public enum KnowledgeFileCategory {
    MODEL_3D,
    DOCUMENT;

    /** glTF 模型文件类型与规范化 MIME；上传存储与原文件接口统一使用此映射。 */
    private static final Map<String, String> MODEL_CONTENT_TYPES =
            Map.of("glb", "model/gltf-binary", "gltf", "model/gltf+json");

    /** 3D 模型文件类型集合。 */
    public static Set<String> modelFileTypes() {
        return MODEL_CONTENT_TYPES.keySet();
    }

    /** 3D 模型规范化 MIME 集合。 */
    public static Set<String> modelContentTypes() {
        return Set.copyOf(MODEL_CONTENT_TYPES.values());
    }

    /** 模型文件类型对应的规范化 MIME；非模型类型返回空。 */
    public static Optional<String> modelContentType(String fileType) {
        return fileType == null
                ? Optional.empty()
                : Optional.ofNullable(MODEL_CONTENT_TYPES.get(fileType));
    }
}
