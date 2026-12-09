package com.xuejiai.aaf.module.ai.scene3d;

import java.util.List;

/**
 * 3D 场景清单：部件层级、材质、动画、表情、供应商与总成。
 *
 * <p>唯一来源为 classpath {@code scene3d/{sceneId}/manifest.json}，由 {@link SceneManifestRegistry} 启动时加载；
 * 清单接口原样返回，{@link SceneControlTool} 以其作为指令白名单。字段名是前后端共同契约。
 */
public record SceneManifest(
        String sceneId,
        String name,
        String model,
        List<Part> parts,
        List<Material> materials,
        List<Animation> animations,
        List<Expression> expressions,
        List<Supplier> suppliers,
        List<Assembly> assemblies) {

    /** 部件：{@code node} 与模型网格节点名一致，{@code parent} 为空表示根部件。 */
    public record Part(
            String key,
            String name,
            String node,
            String parent,
            List<String> materials,
            String supplier,
            String assembly,
            String version,
            List<String> replaces,
            String description) {}

    /** 材质。 */
    public record Material(String key, String name, String category, String description) {}

    /** 动画：{@code bones} 为驱动的骨骼，{@code drivesParts} 为随之运动的部件；{@code holdOnFinish} 为非循环动画播完后停在最后一帧（不回到待机）。 */
    public record Animation(
            String key,
            String name,
            boolean loop,
            boolean holdOnFinish,
            List<String> bones,
            List<String> drivesParts) {}

    /** 表情（头部 morph target）。 */
    public record Expression(String key, String name) {}

    /** 供应商。 */
    public record Supplier(String key, String name, String region) {}

    /** 总成：由若干部件组成。 */
    public record Assembly(String key, String name, List<String> parts) {}
}
