package com.xuejiai.aaf.framework.engine.knowledge.importer;

import java.util.List;
import java.util.Map;

/**
 * 3D 资产概要：只供列表与预览展示，不参与检索（AAF-131）。
 *
 * @param format 文件格式，{@code glb} 或 {@code gltf}
 * @param bboxMin 模型根空间包围盒最小点（x, y, z），无网格时为 null
 * @param bboxMax 模型根空间包围盒最大点（x, y, z），无网格时为 null
 * @param animationDrivenParts 动画名 → 被驱动的部件节点名（清洗后，含模型内重名下标）；含全部动画，按动画下标顺序
 * @param expressionNames 表情名（清洗后，按小写去重），按首次出现顺序；动画名即 animationDrivenParts 的键
 */
public record ModelAssetProfile(
        String format,
        int parts,
        int materials,
        int animations,
        int expressions,
        int bones,
        long triangles,
        double[] bboxMin,
        double[] bboxMax,
        Map<String, List<String>> animationDrivenParts,
        List<String> expressionNames) {}
