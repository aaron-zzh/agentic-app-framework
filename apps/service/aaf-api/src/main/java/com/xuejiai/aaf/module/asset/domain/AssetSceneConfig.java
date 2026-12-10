package com.xuejiai.aaf.module.asset.domain;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.function.Supplier;

import com.fasterxml.jackson.annotation.JsonInclude;

import com.xuejiai.aaf.framework.engine.knowledge.importer.GltfImporter;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelAssetProfile;
import com.xuejiai.aaf.module.asset.ErrorCodeConstants;

import tools.jackson.databind.JsonNode;

/**
 * 3D 场景配置（AAF-133 方案 C），持久化为 {@code asset_model.scene_config}；结构见设计文档 D22。
 *
 * <p>parts、materials、animations、expressions 四组的键为解析得到的原名（部件为 {@link
 * ModelAssetProfile.PartNode#name()}，材质为 {@link ModelAssetProfile#materialNames()} 的元素，动画为 {@link
 * ModelAssetProfile#animationDrivenParts()} 的键，表情为 {@link ModelAssetProfile#expressionNames()}
 * 的元素）； suppliers、assemblies 两组的键为业务编号，不受解析结果约束。各组按插入顺序保存。
 */
public record AssetSceneConfig(
        Map<String, PartConfig> parts,
        Map<String, MaterialConfig> materials,
        Map<String, AnimationConfig> animations,
        Map<String, ExpressionConfig> expressions,
        Map<String, SupplierConfig> suppliers,
        Map<String, AssemblyConfig> assemblies) {

    static final String PARTS = "parts";
    static final String MATERIALS = "materials";
    static final String ANIMATIONS = "animations";
    static final String EXPRESSIONS = "expressions";
    static final String SUPPLIERS = "suppliers";
    static final String ASSEMBLIES = "assemblies";

    /** 中文名长度上限（字符）。 */
    public static final int MAX_NAME_LENGTH = 32;

    /** 描述长度上限（字符）。 */
    public static final int MAX_DESCRIPTION_LENGTH = 500;

    /** 其余字符串（编号、版本、分类、地区等）长度上限（字符）。 */
    public static final int MAX_TEXT_LENGTH = 64;

    /** 部件 replaces 最大项数。 */
    public static final int MAX_REPLACES = 20;

    /** 各组键（及部件 parent 引用）长度上限（字符）。 */
    public static final int MAX_KEY_LENGTH = 100;

    /** 整份配置序列化后的字节上限。 */
    public static final int MAX_BYTES = 64 * 1024;

    private static final Set<String> GROUPS =
            Set.of(PARTS, MATERIALS, ANIMATIONS, EXPRESSIONS, SUPPLIERS, ASSEMBLIES);
    private static final Set<String> PART_FIELDS =
            Set.of("name", "parent", "supplier", "assembly", "version", "replaces", "description");
    private static final Set<String> MATERIAL_FIELDS = Set.of("name", "category", "description");
    private static final Set<String> ANIMATION_FIELDS = Set.of("name", "loop", "holdOnFinish");
    private static final Set<String> EXPRESSION_FIELDS = Set.of("name");
    private static final Set<String> SUPPLIER_FIELDS = Set.of("name", "region");
    private static final Set<String> ASSEMBLY_FIELDS = Set.of("name");

    private static final AssetSceneConfig EMPTY =
            new AssetSceneConfig(null, null, null, null, null, null);

    /**
     * name 等字段均可空：空表示未配置，展示回退原名。
     *
     * @param parent 上级部件 key，覆盖解析推算的上级部件（{@link ModelAssetProfile.PartNode#parent()}）；空表示沿用推算值
     */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record PartConfig(
            String name,
            String parent,
            String supplier,
            String assembly,
            String version,
            List<String> replaces,
            String description) {

        public PartConfig {
            replaces = replaces == null ? List.of() : List.copyOf(replaces);
        }

        static PartConfig named(String name) {
            return new PartConfig(name, null, null, null, null, List.of(), null);
        }

        PartConfig withoutParent() {
            return new PartConfig(name, null, supplier, assembly, version, replaces, description);
        }
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record MaterialConfig(String name, String category, String description) {}

    /** loop、holdOnFinish 缺项按不循环、不停在末帧。 */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record AnimationConfig(String name, boolean loop, boolean holdOnFinish) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record ExpressionConfig(String name) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record SupplierConfig(String name, String region) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record AssemblyConfig(String name) {}

    public AssetSceneConfig {
        parts = copy(parts, () -> PartConfig.named(null));
        materials = copy(materials, () -> new MaterialConfig(null, null, null));
        animations = copy(animations, () -> new AnimationConfig(null, false, false));
        expressions = copy(expressions, () -> new ExpressionConfig(null));
        suppliers = copy(suppliers, () -> new SupplierConfig(null, null));
        assemblies = copy(assemblies, () -> new AssemblyConfig(null));
    }

    public static AssetSceneConfig empty() {
        return EMPTY;
    }

    /**
     * 校验管理员提交的完整配置（D25）：结构合法且各组的键属于 profile；非法时抛 {@code ASSET_MODEL_SCENE_CONFIG_INVALID}（400）。
     *
     * @param profile 本次写入后资产的解析概要；为空（从未解析成功）时只接受空配置
     */
    public static AssetSceneConfig validated(JsonNode submitted, ModelAssetProfile profile) {
        return fromJson(submitted).checkedAgainst(profile);
    }

    /** 只做结构校验的解析：顶层与各项只允许 D22 列出的字段，类型、长度、项数与总大小合规；不校验键是否属于解析结果。 null 或 JSON null 视为空配置。 */
    public static AssetSceneConfig fromJson(JsonNode submitted) {
        if (submitted == null || submitted.isNull()) {
            return EMPTY;
        }
        if (!submitted.isObject()) {
            throw invalid("必须是 JSON 对象");
        }
        if (submitted.toString().getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
            throw invalid("超过 " + (MAX_BYTES / 1024) + " KB");
        }
        for (var group : submitted.propertyNames()) {
            if (!GROUPS.contains(group)) {
                throw invalid("不支持 " + group + "，只允许 " + String.join("、", orderedGroups()));
            }
        }
        return new AssetSceneConfig(
                group(
                        submitted,
                        PARTS,
                        PART_FIELDS,
                        (path, item) ->
                                new PartConfig(
                                        name(item, path),
                                        text(item, path, "parent", MAX_KEY_LENGTH),
                                        text(item, path, "supplier", MAX_TEXT_LENGTH),
                                        text(item, path, "assembly", MAX_TEXT_LENGTH),
                                        text(item, path, "version", MAX_TEXT_LENGTH),
                                        replaces(item, path),
                                        text(item, path, "description", MAX_DESCRIPTION_LENGTH))),
                group(
                        submitted,
                        MATERIALS,
                        MATERIAL_FIELDS,
                        (path, item) ->
                                new MaterialConfig(
                                        name(item, path),
                                        text(item, path, "category", MAX_TEXT_LENGTH),
                                        text(item, path, "description", MAX_DESCRIPTION_LENGTH))),
                group(
                        submitted,
                        ANIMATIONS,
                        ANIMATION_FIELDS,
                        (path, item) ->
                                new AnimationConfig(
                                        name(item, path),
                                        bool(item, path, "loop"),
                                        bool(item, path, "holdOnFinish"))),
                group(
                        submitted,
                        EXPRESSIONS,
                        EXPRESSION_FIELDS,
                        (path, item) -> new ExpressionConfig(name(item, path))),
                group(
                        submitted,
                        SUPPLIERS,
                        SUPPLIER_FIELDS,
                        (path, item) ->
                                new SupplierConfig(
                                        name(item, path),
                                        text(item, path, "region", MAX_TEXT_LENGTH))),
                group(
                        submitted,
                        ASSEMBLIES,
                        ASSEMBLY_FIELDS,
                        (path, item) -> new AssemblyConfig(name(item, path))));
    }

    /**
     * 按解析概要校验键：四组的键必须属于 profile，部件引用的供应商、总成必须是本配置中已有的键；profile 为空时只接受空配置。
     *
     * @return 本配置
     */
    public AssetSceneConfig checkedAgainst(ModelAssetProfile profile) {
        if (profile == null) {
            if (!equals(EMPTY)) {
                throw invalid("模型尚未解析成功，只能提交空配置");
            }
            return this;
        }
        requireKeys(PARTS, parts.keySet(), partNames(profile));
        requireKeys(MATERIALS, materials.keySet(), materialNames(profile));
        requireKeys(ANIMATIONS, animations.keySet(), animationNames(profile));
        requireKeys(EXPRESSIONS, expressions.keySet(), expressionNames(profile));
        var partNameSet = new HashSet<>(partNames(profile));
        parts.forEach(
                (key, part) -> {
                    if (part.parent() != null) {
                        if (part.parent().equals(key)) {
                            throw invalid(PARTS + "." + key + ".parent 不能是部件自身");
                        }
                        if (!partNameSet.contains(part.parent())) {
                            throw invalid(
                                    PARTS
                                            + "."
                                            + key
                                            + ".parent 引用的 "
                                            + part.parent()
                                            + " 不在当前模型中");
                        }
                    }
                    if (part.supplier() != null && !suppliers.containsKey(part.supplier())) {
                        throw invalid(
                                PARTS
                                        + "."
                                        + key
                                        + ".supplier 引用的 "
                                        + part.supplier()
                                        + " 不在 suppliers 中");
                    }
                    if (part.assembly() != null && !assemblies.containsKey(part.assembly())) {
                        throw invalid(
                                PARTS
                                        + "."
                                        + key
                                        + ".assembly 引用的 "
                                        + part.assembly()
                                        + " 不在 assemblies 中");
                    }
                });
        var cyclic = cyclicPart(profile, parts);
        if (cyclic != null) {
            throw invalid(PARTS + "." + cyclic + ".parent 使上级部件形成循环");
        }
        return this;
    }

    /** 部件的上级部件 key：配置 parent 优先，否则为解析推算值（顶层为 null）。 */
    public String parentOf(ModelAssetProfile.PartNode node) {
        var config = parts.get(node.name());
        return config != null && config.parent() != null ? config.parent() : node.parent();
    }

    /**
     * 解析后对齐（D24）：四组按 profile 中的原名顺序，每个原名写入一项——保留已有配置，缺失的按词表生成默认配置；移除不存在的原名。 suppliers、assemblies
     * 原样保留，不做级联清理；部件 parent 在新概要中失效（不存在、指向自身或形成循环）时清除，回退推算值。
     */
    public AssetSceneConfig reconcile(ModelAssetProfile profile) {
        return new AssetSceneConfig(
                withValidParents(
                        aligned(
                                parts,
                                partNames(profile),
                                name ->
                                        PartConfig.named(
                                                AssetSceneConfigDefaults.part(name).orElse(null))),
                        profile),
                aligned(
                        materials,
                        materialNames(profile),
                        name -> new MaterialConfig(null, null, null)),
                aligned(animations, animationNames(profile), AssetSceneConfigDefaults::animation),
                aligned(
                        expressions,
                        expressionNames(profile),
                        name ->
                                new ExpressionConfig(
                                        AssetSceneConfigDefaults.expression(name).orElse(null))),
                suppliers,
                assemblies);
    }

    /** 以提交的配置覆盖当前配置：同组同键整项替换，其余保留（创建时覆盖在对齐生成的默认配置之上）。 */
    public AssetSceneConfig overlay(AssetSceneConfig submitted) {
        return new AssetSceneConfig(
                merged(parts, submitted.parts()),
                merged(materials, submitted.materials()),
                merged(animations, submitted.animations()),
                merged(expressions, submitted.expressions()),
                merged(suppliers, submitted.suppliers()),
                merged(assemblies, submitted.assemblies()));
    }

    /** 进入派生文档的部分（D31）：四组的中文名，键为原名，只含有中文名的项。 */
    public GltfImporter.ModelDisplayNames knowledgeNames() {
        return new GltfImporter.ModelDisplayNames(
                names(parts, PartConfig::name),
                names(materials, MaterialConfig::name),
                names(animations, AnimationConfig::name),
                names(expressions, ExpressionConfig::name));
    }

    /** profile 中的部件名，按节点下标顺序；旧概要缺项时为空。 */
    public static List<String> partNames(ModelAssetProfile profile) {
        if (profile == null || profile.partNodes() == null) {
            return List.of();
        }
        return profile.partNodes().stream().map(ModelAssetProfile.PartNode::name).toList();
    }

    /** profile 中的材质名，按材质下标顺序；旧概要缺项时为空。 */
    public static List<String> materialNames(ModelAssetProfile profile) {
        if (profile == null || profile.materialNames() == null) {
            return List.of();
        }
        return List.copyOf(profile.materialNames());
    }

    /** profile 中的动画原名，按动画下标顺序。 */
    public static List<String> animationNames(ModelAssetProfile profile) {
        if (profile == null || profile.animationDrivenParts() == null) {
            return List.of();
        }
        return List.copyOf(profile.animationDrivenParts().keySet());
    }

    /** profile 中的表情原名，按首次出现顺序。 */
    public static List<String> expressionNames(ModelAssetProfile profile) {
        if (profile == null || profile.expressionNames() == null) {
            return List.of();
        }
        return List.copyOf(profile.expressionNames());
    }

    // ---------- 结构解析 ----------

    private static List<String> orderedGroups() {
        return List.of(PARTS, MATERIALS, ANIMATIONS, EXPRESSIONS, SUPPLIERS, ASSEMBLIES);
    }

    private static <T> Map<String, T> group(
            JsonNode root,
            String group,
            Set<String> fields,
            BiFunction<String, JsonNode, T> reader) {
        var node = root.get(group);
        if (node == null || node.isNull()) {
            return Map.of();
        }
        if (!node.isObject()) {
            throw invalid(group + " 必须是 JSON 对象");
        }
        var result = new LinkedHashMap<String, T>();
        for (var key : node.propertyNames()) {
            var path = group + "." + key;
            if (key.isBlank()) {
                throw invalid(group + " 的键不能为空");
            }
            if (key.length() > MAX_KEY_LENGTH) {
                throw invalid(path + " 的键超过 " + MAX_KEY_LENGTH + " 个字符");
            }
            var item = node.get(key);
            if (item == null || !item.isObject()) {
                throw invalid(path + " 必须是 JSON 对象");
            }
            for (var field : item.propertyNames()) {
                if (!fields.contains(field)) {
                    throw invalid(path + " 不支持字段 " + field);
                }
            }
            result.put(key, reader.apply(path, item));
        }
        return result;
    }

    /** name：去首尾空白后非空、不超过 {@link #MAX_NAME_LENGTH} 字；缺省或 null 表示未配置。 */
    private static String name(JsonNode item, String path) {
        var value = item.get("name");
        if (value == null || value.isNull()) {
            return null;
        }
        if (!value.isString()) {
            throw invalid(path + ".name 必须是字符串");
        }
        var name = value.asString().strip();
        if (name.isEmpty()) {
            throw invalid(path + ".name 不能为空");
        }
        requireLength(path + ".name", name, MAX_NAME_LENGTH);
        return name;
    }

    /** 其余字符串：去首尾空白，空白视为未配置。 */
    private static String text(JsonNode item, String path, String field, int maxLength) {
        var value = item.get(field);
        if (value == null || value.isNull()) {
            return null;
        }
        if (!value.isString()) {
            throw invalid(path + "." + field + " 必须是字符串");
        }
        var text = value.asString().strip();
        if (text.isEmpty()) {
            return null;
        }
        requireLength(path + "." + field, text, maxLength);
        return text;
    }

    private static List<String> replaces(JsonNode item, String path) {
        var value = item.get("replaces");
        if (value == null || value.isNull()) {
            return List.of();
        }
        if (!value.isArray()) {
            throw invalid(path + ".replaces 必须是字符串数组");
        }
        if (value.size() > MAX_REPLACES) {
            throw invalid(path + ".replaces 超过 " + MAX_REPLACES + " 项");
        }
        var result = new ArrayList<String>(value.size());
        for (var element : value) {
            if (!element.isString()) {
                throw invalid(path + ".replaces 必须是字符串数组");
            }
            var text = element.asString().strip();
            if (text.isEmpty()) {
                throw invalid(path + ".replaces 不能含空字符串");
            }
            requireLength(path + ".replaces", text, MAX_TEXT_LENGTH);
            result.add(text);
        }
        return result;
    }

    private static boolean bool(JsonNode item, String path, String field) {
        var value = item.get(field);
        if (value == null || value.isNull()) {
            return false;
        }
        if (!value.isBoolean()) {
            throw invalid(path + "." + field + " 必须是布尔值");
        }
        return value.asBoolean();
    }

    private static void requireLength(String path, String value, int maxLength) {
        if (value.codePointCount(0, value.length()) > maxLength) {
            throw invalid(path + " 超过 " + maxLength + " 个字符");
        }
    }

    private static void requireKeys(String group, Set<String> keys, List<String> allowed) {
        var allowedSet = new HashSet<>(allowed);
        for (var key : keys) {
            if (!allowedSet.contains(key)) {
                throw invalid(group + "." + key + " 不在当前模型中");
            }
        }
    }

    // ---------- 对齐与合并 ----------

    /** 逐个保留仍有效的 parent：指向当前部件、不是自身、加入后不形成循环；无效的清除。 */
    private static Map<String, PartConfig> withValidParents(
            Map<String, PartConfig> aligned, ModelAssetProfile profile) {
        var names = new HashSet<>(partNames(profile));
        var result = new LinkedHashMap<String, PartConfig>();
        aligned.forEach(
                (key, part) ->
                        result.put(key, part.parent() == null ? part : part.withoutParent()));
        aligned.forEach(
                (key, part) -> {
                    if (part.parent() == null
                            || part.parent().equals(key)
                            || !names.contains(part.parent())) {
                        return;
                    }
                    result.put(key, part);
                    if (cyclicPart(profile, result) != null) {
                        result.put(key, part.withoutParent());
                    }
                });
        return result;
    }

    /** 按有效上级（配置 parent 优先，否则推算值）检查循环；返回首个处于或通向循环的部件 key，无循环为 null。 */
    private static String cyclicPart(ModelAssetProfile profile, Map<String, PartConfig> parts) {
        if (profile == null || profile.partNodes() == null) {
            return null;
        }
        var parents = new HashMap<String, String>();
        for (var node : profile.partNodes()) {
            var config = parts.get(node.name());
            parents.put(
                    node.name(),
                    config != null && config.parent() != null ? config.parent() : node.parent());
        }
        for (var start : parents.keySet()) {
            var seen = new HashSet<String>();
            var current = start;
            while (current != null) {
                if (!seen.add(current)) {
                    return start;
                }
                current = parents.get(current);
            }
        }
        return null;
    }

    private static <T> Map<String, T> aligned(
            Map<String, T> current, List<String> names, Function<String, T> defaults) {
        var result = new LinkedHashMap<String, T>();
        for (var name : names) {
            var existing = current.get(name);
            result.put(name, existing != null ? existing : defaults.apply(name));
        }
        return result;
    }

    private static <T> Map<String, T> merged(Map<String, T> base, Map<String, T> overlay) {
        var result = new LinkedHashMap<>(base);
        result.putAll(overlay);
        return result;
    }

    private static <T> Map<String, String> names(Map<String, T> group, Function<T, String> name) {
        var result = new LinkedHashMap<String, String>();
        group.forEach(
                (key, item) -> {
                    var value = name.apply(item);
                    if (value != null && !value.isBlank()) {
                        result.put(key, value);
                    }
                });
        return result;
    }

    private static <T> Map<String, T> copy(Map<String, T> source, Supplier<T> empty) {
        if (source == null || source.isEmpty()) {
            return Map.of();
        }
        var result = new LinkedHashMap<String, T>();
        source.forEach(
                (key, value) -> {
                    if (key != null) {
                        result.put(key, value == null ? empty.get() : value);
                    }
                });
        return Collections.unmodifiableMap(result);
    }

    private static RuntimeException invalid(String reason) {
        return exception(ErrorCodeConstants.ASSET_MODEL_SCENE_CONFIG_INVALID, reason);
    }
}
