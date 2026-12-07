package com.xuejiai.aaf.module.knowledge.enums;

import java.util.Set;

/**
 * 知识库文档文件大类，用于列表服务端筛选（AAF-131）。
 *
 * <p>按 {@code file_type} 划分：{@link #MODEL_3D} 为 glTF 模型（glb、gltf，仅经资产派生入库），{@link #DOCUMENT} 为其余类型。
 */
public enum KnowledgeFileCategory {
    MODEL_3D,
    DOCUMENT;

    private static final Set<String> MODEL_FILE_TYPES = Set.of("glb", "gltf");

    /** 3D 模型文件类型集合；用于列表筛选与知识库直传拒收。 */
    public static Set<String> modelFileTypes() {
        return MODEL_FILE_TYPES;
    }
}
