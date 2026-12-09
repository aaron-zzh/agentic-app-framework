package com.xuejiai.aaf.framework.engine.knowledge.importer;

import java.util.List;
import java.util.Map;

/**
 * 3D 资产概要：只供列表、预览与 3D 场景展示，不参与检索（AAF-131、AAF-133 D23）。
 *
 * @param format 文件格式，{@code glb} 或 {@code gltf}
 * @param bboxMin 模型根空间包围盒最小点（x, y, z），无网格时为 null
 * @param bboxMax 模型根空间包围盒最大点（x, y, z），无网格时为 null
 * @param animationDrivenParts 动画名 → 被驱动的部件节点名（清洗后，含模型内重名下标）；含全部动画，按动画下标顺序
 * @param expressionNames 表情名（清洗后，按小写去重），按首次出现顺序；动画名即 animationDrivenParts 的键
 * @param partNodes 部件节点，按节点下标顺序；名称与 animationDrivenParts 中的部件名同一清洗规则（重名追加 #下标）；
 *     旧版本导入器产出的概要缺此项时为 null，读取方按空列表处理
 * @param materialNames 材质名（清洗后），按材质下标顺序；缺项处理同 partNodes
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
        List<String> expressionNames,
        List<PartNode> partNodes,
        List<String> materialNames) {

    /**
     * 部件节点。
     *
     * @param name 部件名
     * @param parent 上级部件名：最近的带网格祖先节点，或挂载在祖先骨骼上的部件；跳过其余骨骼与无网格节点。顶层部件为 null（允许多个顶层部件）
     * @param materials 部件网格使用的材质名，按首次使用顺序
     */
    public record PartNode(String name, String parent, List<String> materials) {}
}
