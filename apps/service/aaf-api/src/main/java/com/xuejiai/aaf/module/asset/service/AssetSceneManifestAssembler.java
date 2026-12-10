package com.xuejiai.aaf.module.asset.service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;

import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelAssetProfile;
import com.xuejiai.aaf.module.asset.api.SceneManifest;
import com.xuejiai.aaf.module.asset.domain.AssetModel;
import com.xuejiai.aaf.module.asset.domain.AssetSceneConfig;

/**
 * 场景清单组装（D28）：纯函数，输入已解析资产，输出 {@link SceneManifest}。
 *
 * <p>顺序：部件按 partNodes，材质按 materialNames，动画按 animationDrivenParts，表情按 expressionNames，供应商与总成按配置顺序。
 * 中文名无配置时回退原名；部件上级为配置 parent，否则为解析推算值。
 */
public final class AssetSceneManifestAssembler {

    /** 场景用模型文件地址模板，与 scene3d 文件接口一致。 */
    static final String MODEL_URL = "/api/scene3d/assets/%s/file";

    private AssetSceneManifestAssembler() {}

    public static SceneManifest assemble(AssetModel asset) {
        var profile = asset.getProfile();
        var config =
                asset.getSceneConfig() == null ? AssetSceneConfig.empty() : asset.getSceneConfig();
        var parts = parts(profile, config);
        return new SceneManifest(
                asset.getStableId(),
                asset.getName(),
                MODEL_URL.formatted(asset.getStableId()),
                parts,
                materials(config, profile),
                animations(config, profile),
                expressions(config, profile),
                suppliers(config),
                assemblies(config, parts));
    }

    private static List<SceneManifest.Part> parts(
            ModelAssetProfile profile, AssetSceneConfig config) {
        if (profile == null || profile.partNodes() == null) {
            return List.of();
        }
        var result = new ArrayList<SceneManifest.Part>(profile.partNodes().size());
        for (var node : profile.partNodes()) {
            var part = config.parts().get(node.name());
            result.add(
                    new SceneManifest.Part(
                            node.name(),
                            nameOr(part == null ? null : part.name(), node.name()),
                            config.parentOf(node),
                            node.materials() == null ? List.of() : List.copyOf(node.materials()),
                            part == null ? null : part.supplier(),
                            part == null ? null : part.assembly(),
                            part == null ? null : part.version(),
                            part == null ? List.of() : part.replaces(),
                            part == null ? null : part.description()));
        }
        return List.copyOf(result);
    }

    private static List<SceneManifest.Material> materials(
            AssetSceneConfig config, ModelAssetProfile profile) {
        return AssetSceneConfig.materialNames(profile).stream()
                .map(
                        key -> {
                            var material = config.materials().get(key);
                            return new SceneManifest.Material(
                                    key,
                                    nameOr(material == null ? null : material.name(), key),
                                    material == null ? null : material.category(),
                                    material == null ? null : material.description());
                        })
                .toList();
    }

    private static List<SceneManifest.Animation> animations(
            AssetSceneConfig config, ModelAssetProfile profile) {
        if (profile == null || profile.animationDrivenParts() == null) {
            return List.of();
        }
        var result = new ArrayList<SceneManifest.Animation>();
        profile.animationDrivenParts()
                .forEach(
                        (key, drives) -> {
                            var animation = config.animations().get(key);
                            result.add(
                                    new SceneManifest.Animation(
                                            key,
                                            nameOr(
                                                    animation == null ? null : animation.name(),
                                                    key),
                                            animation != null && animation.loop(),
                                            animation != null && animation.holdOnFinish(),
                                            drives == null ? List.of() : List.copyOf(drives)));
                        });
        return List.copyOf(result);
    }

    private static List<SceneManifest.Expression> expressions(
            AssetSceneConfig config, ModelAssetProfile profile) {
        return AssetSceneConfig.expressionNames(profile).stream()
                .map(
                        key -> {
                            var expression = config.expressions().get(key);
                            return new SceneManifest.Expression(
                                    key,
                                    nameOr(expression == null ? null : expression.name(), key));
                        })
                .toList();
    }

    private static List<SceneManifest.Supplier> suppliers(AssetSceneConfig config) {
        var result = new ArrayList<SceneManifest.Supplier>();
        config.suppliers()
                .forEach(
                        (key, supplier) ->
                                result.add(
                                        new SceneManifest.Supplier(
                                                key,
                                                nameOr(supplier.name(), key),
                                                supplier.region())));
        return List.copyOf(result);
    }

    private static List<SceneManifest.Assembly> assemblies(
            AssetSceneConfig config, List<SceneManifest.Part> parts) {
        var members = new LinkedHashMap<String, List<String>>();
        for (var part : parts) {
            if (part.assembly() != null) {
                members.computeIfAbsent(part.assembly(), key -> new ArrayList<>()).add(part.key());
            }
        }
        var result = new ArrayList<SceneManifest.Assembly>();
        config.assemblies()
                .forEach(
                        (key, assembly) ->
                                result.add(
                                        new SceneManifest.Assembly(
                                                key,
                                                nameOr(assembly.name(), key),
                                                List.copyOf(
                                                        members.getOrDefault(key, List.of())))));
        return List.copyOf(result);
    }

    private static String nameOr(String name, String fallback) {
        return name == null || name.isBlank() ? fallback : name;
    }
}
