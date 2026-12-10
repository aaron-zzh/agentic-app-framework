package com.xuejiai.aaf.module.asset.api;

import java.util.List;
import java.util.UUID;

/**
 * 3D 场景清单：由资产的解析概要与场景配置组装（AAF-133 D28），字段名是前后端与 {@code scene_control} 的共同契约。
 *
 * @param model 场景用模型文件地址 {@code /api/scene3d/assets/{assetId}/file}
 */
public record SceneManifest(
        UUID assetId,
        String name,
        String model,
        List<Part> parts,
        List<Material> materials,
        List<Animation> animations,
        List<Expression> expressions,
        List<Supplier> suppliers,
        List<Assembly> assemblies) {

    /**
     * 部件：key 即模型网格节点名。
     *
     * @param name 配置中文名，无则原名
     * @param parent 上级部件 key：配置 parent 优先，否则为解析推算值；顶层为 null（允许多个顶层部件）
     */
    public record Part(
            String key,
            String name,
            String parent,
            List<String> materials,
            String supplier,
            String assembly,
            String version,
            List<String> replaces,
            String description) {}

    public record Material(String key, String name, String category, String description) {}

    /** loop、holdOnFinish 来自配置，缺项按不循环、不停在末帧；drivesParts 为随之运动的部件 key。 */
    public record Animation(
            String key,
            String name,
            boolean loop,
            boolean holdOnFinish,
            List<String> drivesParts) {}

    /** 表情（morph target）。 */
    public record Expression(String key, String name) {}

    public record Supplier(String key, String name, String region) {}

    /** parts 由部件配置的 assembly 反查，按部件顺序。 */
    public record Assembly(String key, String name, List<String> parts) {}
}
