package com.xuejiai.aaf.module.ai.scene3d;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.JsonUtils;

import lombok.extern.slf4j.Slf4j;

/**
 * 3D 场景清单注册表：启动时加载 classpath {@code scene3d/{sceneId}/manifest.json}，清单接口与 {@link SceneControlTool}
 * 共用。
 *
 * <p>加载时校验清单内部引用一致（父部件、材质、供应商、总成、动画驱动部件），不一致直接启动失败，避免前端与工具拿到自相矛盾的白名单。
 */
@Slf4j
@Component
public class SceneManifestRegistry {

    static final String LOCATION_PATTERN = "classpath*:scene3d/*/manifest.json";

    private final Map<String, SceneManifest> manifests;

    public SceneManifestRegistry() {
        this.manifests = load();
        log.info("已加载 3D 场景清单: {}", manifests.keySet());
    }

    /** 按场景 ID 查找清单。 */
    public Optional<SceneManifest> find(String sceneId) {
        return Optional.ofNullable(sceneId).map(manifests::get);
    }

    /** 已登记的场景 ID。 */
    public Set<String> sceneIds() {
        return manifests.keySet();
    }

    private static Map<String, SceneManifest> load() {
        try {
            var resources =
                    new PathMatchingResourcePatternResolver().getResources(LOCATION_PATTERN);
            var result = new LinkedHashMap<String, SceneManifest>();
            for (var resource : resources) {
                var manifest =
                        JsonUtils.parseObject(
                                resource.getContentAsString(StandardCharsets.UTF_8),
                                SceneManifest.class);
                validate(manifest, resource.getDescription());
                if (result.put(manifest.sceneId(), manifest) != null) {
                    throw new IllegalStateException("3D 场景 ID 重复: " + manifest.sceneId());
                }
            }
            return Map.copyOf(result);
        } catch (IOException failure) {
            throw new IllegalStateException("读取 3D 场景清单失败", failure);
        }
    }

    private static void validate(SceneManifest manifest, String source) {
        if (manifest == null || isBlank(manifest.sceneId()) || isBlank(manifest.model())) {
            throw new IllegalStateException("3D 场景清单缺少 sceneId 或 model: " + source);
        }
        var parts = keys(manifest.parts(), SceneManifest.Part::key, "部件", source);
        var materials = keys(manifest.materials(), SceneManifest.Material::key, "材质", source);
        var suppliers = keys(manifest.suppliers(), SceneManifest.Supplier::key, "供应商", source);
        var assemblies = keys(manifest.assemblies(), SceneManifest.Assembly::key, "总成", source);
        keys(manifest.animations(), SceneManifest.Animation::key, "动画", source);
        keys(manifest.expressions(), SceneManifest.Expression::key, "表情", source);
        var roots = 0;
        for (var part : manifest.parts()) {
            if (part.parent() == null) {
                roots++;
            } else {
                requireKnown(
                        parts, Collections.singletonList(part.parent()), "父部件", part.key(), source);
            }
            requireKnown(materials, part.materials(), "材质", part.key(), source);
            requireKnown(
                    suppliers,
                    Collections.singletonList(part.supplier()),
                    "供应商",
                    part.key(),
                    source);
            requireKnown(
                    assemblies,
                    Collections.singletonList(part.assembly()),
                    "总成",
                    part.key(),
                    source);
        }
        if (roots != 1) {
            throw new IllegalStateException("3D 场景清单必须恰有一个根部件: " + source);
        }
        for (var assembly : manifest.assemblies()) {
            requireKnown(parts, assembly.parts(), "部件", assembly.key(), source);
            for (var partKey : assembly.parts()) {
                var owner =
                        manifest.parts().stream()
                                .filter(part -> part.key().equals(partKey))
                                .findFirst()
                                .orElseThrow();
                if (!assembly.key().equals(owner.assembly())) {
                    throw new IllegalStateException(
                            "部件 " + partKey + " 的总成与总成 " + assembly.key() + " 不一致: " + source);
                }
            }
        }
        for (var animation : manifest.animations()) {
            requireKnown(parts, animation.drivesParts(), "驱动部件", animation.key(), source);
        }
    }

    private static <T> Set<String> keys(
            List<T> items, Function<T, String> key, String label, String source) {
        if (items == null || items.isEmpty()) {
            throw new IllegalStateException("3D 场景清单缺少" + label + ": " + source);
        }
        var values = items.stream().map(key).collect(Collectors.toList());
        if (values.stream().anyMatch(SceneManifestRegistry::isBlank)) {
            throw new IllegalStateException("3D 场景清单" + label + " key 不能为空: " + source);
        }
        var unique = Set.copyOf(values);
        if (unique.size() != values.size()) {
            throw new IllegalStateException("3D 场景清单" + label + " key 重复: " + source);
        }
        return unique;
    }

    private static void requireKnown(
            Set<String> known, Collection<String> refs, String label, String owner, String source) {
        if (refs == null || !known.containsAll(refs)) {
            throw new IllegalStateException(
                    owner + " 引用了未登记的" + label + " " + refs + ": " + source);
        }
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
