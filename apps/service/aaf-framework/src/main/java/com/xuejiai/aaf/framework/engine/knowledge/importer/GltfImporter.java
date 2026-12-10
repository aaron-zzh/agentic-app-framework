package com.xuejiai.aaf.framework.engine.knowledge.importer;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.math.MathContext;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.TimeUnit;
import java.util.function.IntFunction;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.framework.engine.knowledge.chunker.TextNormalizer;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractedTriple;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyFragment;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyFragment.EntityTypeDecl;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyFragment.RelationTypeDecl;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.JsonNode;

/**
 * glTF 2.0 结构化导入器（AAF-131）：把 GLB 与内嵌资源的 .gltf 解析为章节化文本、确定性三元组、资产概要与所需本体片段。
 *
 * <ul>
 *   <li>上限：文件字节数 {@link DocumentImportLimits#maxModelBytes()}、节点数 {@link #MAX_MODEL_NODES}、解析耗时
 *       {@link DocumentImportLimits#parseTimeoutMillis()}、总字符数 {@link
 *       DocumentImportLimits#maxCharacters()}
 *   <li>实体名称为 {@code {模型名}/{节点名}}；骨骼与部件分属 BONE、PART 两种类型，同类型内清洗并转小写后重名者追加 {@code #节点下标}
 *   <li>每句只表达一个关系且全文唯一，作为三元组的 evidenceQuote；单节不超过 {@link ModelStructure#MAX_SECTION_CHARACTERS}
 *       字，超出时拆为续节
 *   <li>驱动关系：动画的显著通道（旋转或平移幅度达到阈值）作用于部件的挂载骨骼或部件自身，或作用于蒙皮部件的有效关节（JOINTS_0 中权重大于 {@link
 *       #MIN_JOINT_WEIGHT} 的关节）
 *   <li>组成（AAF-133 D18）：带子模型引用导入时，在常规章节后写"组成：{模型名}"一节，并生成模型到子模型的 {@link #CONTAINS_MODEL}
 *       三元组；子模型与本模型同名时只写文本不生成三元组
 *   <li>显示名（AAF-133 D31）：传入部件、材质、动画、表情中文名时，相关句子写作"部件 左手（{模型名}/Hand.L）使用材质
 *       主体漆面（{模型名}/Main）"，实体名不变，实体描述追加中文名
 *   <li>部件结构（AAF-133 D23）：概要带部件节点（上级部件、材质）与材质名清单
 * </ul>
 */
@Component
@RequiredArgsConstructor
public class GltfImporter implements DocumentImporter {

    /** 导入器版本：解析算法、文本句式或本体片段变化时递增，结构化文档的 fingerprint 随之变化。 */
    public static final String IMPORTER_VERSION = "gltf-importer/v4";

    /** 节点上限：按每节点约百字与 {@code maxCharacters=200_000} 对齐。 */
    static final int MAX_MODEL_NODES = 2000;

    /** 显著旋转阈值（度）：以 RobotExpressive 校准，Wave 中 UpperArm.R 的最大旋转约 4.9°。 */
    static final double SIGNIFICANT_ROTATION_DEGREES = 3.0;

    /** 显著平移阈值：相对模型根空间包围盒对角线的比例。 */
    static final double SIGNIFICANT_TRANSLATION_RATIO = 0.02;

    /** 蒙皮有效关节的最小权重。 */
    static final double MIN_JOINT_WEIGHT = 0.01;

    static final String SOURCE_ATTRIBUTE = "gltf-structure";

    static final String MODEL = "MODEL";
    static final String PART = "PART";
    static final String BONE = "BONE";
    static final String MATERIAL = "MATERIAL";
    static final String ANIMATION = "ANIMATION";
    static final String EXPRESSION = "EXPRESSION";

    static final String PART_OF = "PART_OF";
    static final String USES_MATERIAL = "USES_MATERIAL";
    static final String DRIVES = "DRIVES";
    static final String HAS_EXPRESSION = "HAS_EXPRESSION";
    static final String CONTAINS_MODEL = "CONTAINS_MODEL";

    /** 三元组所需的本体片段，管道在 run 冻结前登记。 */
    static final OntologyFragment ONTOLOGY =
            new OntologyFragment(
                    IMPORTER_VERSION,
                    List.of(
                            new EntityTypeDecl(MODEL, "模型", "三维模型文件描述的整体对象，如角色、设备或场景", null),
                            new EntityTypeDecl(PART, "部件", "三维模型中带网格的可见组成部分", null),
                            new EntityTypeDecl(BONE, "骨骼", "三维模型中用于驱动部件运动的骨骼节点", null),
                            new EntityTypeDecl(MATERIAL, "材质", "三维模型部件表面使用的材质", null),
                            new EntityTypeDecl(ANIMATION, "动画", "三维模型自带的动画片段", null),
                            new EntityTypeDecl(EXPRESSION, "表情", "三维模型部件的形变目标，如面部表情", null)),
                    List.of(
                            new RelationTypeDecl(
                                    PART_OF,
                                    "属于",
                                    "部件或骨骼属于模型，或挂载于上级部件、骨骼",
                                    Set.of(PART, BONE),
                                    Set.of(MODEL, PART, BONE),
                                    true,
                                    false,
                                    false,
                                    "包含"),
                            new RelationTypeDecl(
                                    USES_MATERIAL,
                                    "使用",
                                    "部件使用某种材质",
                                    Set.of(PART),
                                    Set.of(MATERIAL),
                                    true,
                                    false,
                                    false,
                                    "被使用"),
                            new RelationTypeDecl(
                                    DRIVES,
                                    "驱动",
                                    "动画播放时带动部件或骨骼运动",
                                    Set.of(ANIMATION),
                                    Set.of(PART, BONE),
                                    true,
                                    false,
                                    false,
                                    "被驱动"),
                            new RelationTypeDecl(
                                    HAS_EXPRESSION,
                                    "具有表情",
                                    "部件具有某个形变目标表情",
                                    Set.of(PART),
                                    Set.of(EXPRESSION),
                                    true,
                                    false,
                                    false,
                                    "属于部件"),
                            new RelationTypeDecl(
                                    CONTAINS_MODEL,
                                    "包含",
                                    "完整模型由子模型组成",
                                    Set.of(MODEL),
                                    Set.of(MODEL),
                                    true,
                                    false,
                                    false,
                                    "属于")));

    private static final int MAX_MODEL_NAME = 60;
    private static final int MAX_NODE_NAME = 100;
    private static final int MAX_DISPLAY_NAME = 32;
    private static final int MAX_LIST_LINE = 300;
    private static final int MODE_TRIANGLES = 4;
    private static final Pattern WHITESPACE = Pattern.compile("\\s+");
    private static final MathContext DISPLAY = new MathContext(4);

    private final DocumentImportLimits limits;

    @Override
    public Set<String> supportedTypes() {
        return Set.of("glb", "gltf");
    }

    /** 原入口：等价于 {@code importDocument(input, filename, List.of(), null)}。 */
    @Override
    public ImportResult importDocument(InputStream input, String filename) throws IOException {
        return importDocument(input, filename, List.of(), null);
    }

    /**
     * 带组成与显示名的导入：在常规章节之后写"组成：{模型名}"一节，并为每个不同名的子模型生成一条 ({模型名}, MODEL) -CONTAINS_MODEL[包含]-> ({子模型名},
     * MODEL) 确定性三元组。 挂载节点不属于本模型当前部件或骨骼名时，省略该子模型的挂载说明行（AAF-133 D17）。
     *
     * @param components 解析成功的直接子模型，按调用方给定顺序输出；为空时与原入口输出一致
     * @param displayNames 部件、材质、动画与表情的中文显示名，键为原名；可空。有显示名的项在文本中写作"挥手（{模型名}/Wave）"， 实体名不变，实体描述带上中文名
     */
    public ImportResult importDocument(
            InputStream input,
            String filename,
            List<ModelComponent> components,
            ModelDisplayNames displayNames)
            throws IOException {
        var children = components == null ? List.<ModelComponent>of() : List.copyOf(components);
        var names = displayNames == null ? ModelDisplayNames.EMPTY : displayNames;
        var bytes =
                input.readNBytes((int) Math.min(limits.maxModelBytes() + 1, Integer.MAX_VALUE - 8));
        if (bytes.length > limits.maxModelBytes()) {
            throw new IOException("glTF 模型超过大小限制: " + filename);
        }
        var deadline =
                System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(limits.parseTimeoutMillis());
        Runnable guard =
                () -> {
                    if (System.nanoTime() > deadline) {
                        throw new UncheckedIOException(new IOException("glTF 解析超时: " + filename));
                    }
                };
        try {
            var binary = "glb".equals(extension(filename));
            var model = GltfModel.parse(bytes, binary, MAX_MODEL_NODES, guard);
            var result =
                    new Assembly(model, filename, binary ? "glb" : "gltf", guard, names)
                            .build(children);
            if (result.totalCharacters() > limits.maxCharacters()) {
                throw new IOException("glTF 解析文本总字符数超过安全限制: " + filename);
            }
            return result;
        } catch (UncheckedIOException failure) {
            throw failure.getCause();
        } catch (RuntimeException failure) {
            throw new IOException("glTF 解析失败: " + filename, failure);
        }
    }

    private static String extension(String filename) {
        var dot = filename.lastIndexOf('.');
        return dot >= 0 ? filename.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
    }

    /** 按分块规范化的同一规则清洗名称：压缩空白与装饰符号、合并为单行，再按码点截断。 */
    static String cleanName(String raw, int maxCodePoints) {
        if (raw == null) {
            return "";
        }
        var text = WHITESPACE.matcher(TextNormalizer.normalize(raw)).replaceAll(" ").strip();
        if (text.codePointCount(0, text.length()) > maxCodePoints) {
            text = text.substring(0, text.offsetByCodePoints(0, maxCodePoints)).strip();
        }
        return text;
    }

    private static String number(double value) {
        return BigDecimal.valueOf(value).round(DISPLAY).stripTrailingZeros().toPlainString();
    }

    private static String point(double[] value) {
        return "(" + number(value[0]) + ", " + number(value[1]) + ", " + number(value[2]) + ")";
    }

    /**
     * 子模型引用（AAF-133 D18）。
     *
     * @param modelName 子模型解析得到的模型名（MODEL 实体名）
     * @param mountNode 本模型中的部件或骨骼节点名，可空
     */
    public record ModelComponent(String modelName, String mountNode) {}

    /**
     * 部件、材质、动画与表情的中文显示名（AAF-133 D31）。
     *
     * @param parts 部件原名（即 {@link ModelAssetProfile.PartNode#name()}）→ 显示名
     * @param materials 材质原名（即 {@link ModelAssetProfile#materialNames()} 的元素）→ 显示名
     * @param animations 动画原名（清洗后，即 {@link ModelAssetProfile#animationDrivenParts()} 的键）→ 显示名
     * @param expressions 表情原名（即 {@link ModelAssetProfile#expressionNames()} 的元素）→ 显示名
     */
    public record ModelDisplayNames(
            Map<String, String> parts,
            Map<String, String> materials,
            Map<String, String> animations,
            Map<String, String> expressions) {

        static final ModelDisplayNames EMPTY =
                new ModelDisplayNames(Map.of(), Map.of(), Map.of(), Map.of());

        public ModelDisplayNames {
            parts = parts == null ? Map.of() : Map.copyOf(parts);
            materials = materials == null ? Map.of() : Map.copyOf(materials);
            animations = animations == null ? Map.of() : Map.copyOf(animations);
            expressions = expressions == null ? Map.of() : Map.copyOf(expressions);
        }
    }

    /** 一次导入的解析状态。 */
    private static final class Assembly {

        private final GltfModel model;
        private final JsonNode root;
        private final String format;
        private final Runnable guard;
        private final ModelDisplayNames displayNames;
        private final String modelName;
        private final JsonNode nodes;

        /** 带网格的节点（部件），按节点下标升序。 */
        private final List<Integer> parts = new ArrayList<>();

        /** 骨骼节点：蒙皮关节与非蒙皮部件的挂载节点，按节点下标升序。 */
        private final TreeSet<Integer> bones = new TreeSet<>();

        private Map<Integer, String> partNames;
        private Map<Integer, String> boneNames;
        private Map<Integer, String> materialNames;
        private Map<Integer, String> animationNames;

        /** 表情显示名（按小写去重）。 */
        private final Map<String, String> expressionNames = new LinkedHashMap<>();

        private final Map<Integer, Set<Integer>> partMaterials = new LinkedHashMap<>();
        private final Map<Integer, Set<String>> partExpressions = new LinkedHashMap<>();
        private final Map<Integer, Long> partTriangles = new LinkedHashMap<>();
        private double[] bboxMin;
        private double[] bboxMax;

        private final Set<String> sentences = new HashSet<>();
        private final List<ExtractedTriple> triples = new ArrayList<>();
        private final List<DocumentSection> sections = new ArrayList<>();
        private String heading;
        private int level;
        private int continuation;
        private StringBuilder current;
        private boolean hasBody;

        private Assembly(
                GltfModel model,
                String filename,
                String format,
                Runnable guard,
                ModelDisplayNames displayNames) {
            this.model = model;
            this.root = model.root();
            this.format = format;
            this.guard = guard;
            this.displayNames = displayNames;
            this.nodes = root.path("nodes");
            this.modelName = modelName(root, filename);
        }

        private ImportResult build(List<ModelComponent> components) throws IOException {
            collectNodes();
            collectPrimitives();
            var diagonal = diagonal();
            var animations = root.path("animations");
            var drivenParts = new LinkedHashMap<Integer, List<Integer>>();
            var drivenBones = new LinkedHashMap<Integer, List<Integer>>();
            var effectiveJoints = new LinkedHashMap<Integer, Set<Integer>>();
            for (var part : parts) {
                if (isSkinned(part)) {
                    effectiveJoints.put(part, effectiveJoints(part));
                }
            }
            for (var index = 0; index < animations.size(); index++) {
                var targets = significantTargets(animations.get(index), diagonal);
                var partList = new ArrayList<Integer>();
                for (var part : parts) {
                    var joints = effectiveJoints.get(part);
                    var driven =
                            joints != null
                                    ? joints.stream().anyMatch(targets::contains)
                                    : targets.contains(part)
                                            || targets.contains(model.parent(part));
                    if (driven) {
                        partList.add(part);
                    }
                }
                drivenParts.put(index, partList);
                drivenBones.put(index, targets.stream().filter(bones::contains).sorted().toList());
            }

            writeOverview(animations.size());
            writeParts(drivenParts, effectiveJoints);
            writeBones();
            writeMaterials();
            writeAnimations(animations, drivenBones);
            writeExpressions();
            var nodeNames = nodeNames();
            writeComposition(components, nodeNames);
            flush();

            var profileDriven = new LinkedHashMap<String, List<String>>();
            drivenParts.forEach(
                    (animation, list) ->
                            profileDriven.put(
                                    animationNames.get(animation),
                                    list.stream().map(partNames::get).toList()));
            var profile =
                    new ModelAssetProfile(
                            format,
                            parts.size(),
                            materialNames.size(),
                            animationNames.size(),
                            expressionNames.size(),
                            bones.size(),
                            partTriangles.values().stream().mapToLong(Long::longValue).sum(),
                            bboxMin,
                            bboxMax,
                            profileDriven,
                            List.copyOf(expressionNames.values()),
                            partNodes(effectiveJoints),
                            List.copyOf(materialNames.values()));
            long totalCharacters = sections.stream().mapToLong(s -> s.content().length()).sum();
            return new ImportResult(
                    List.copyOf(sections),
                    modelName,
                    totalCharacters,
                    new ModelStructure(IMPORTER_VERSION, triples, profile, ONTOLOGY, nodeNames));
        }

        // ---------- 结构收集 ----------

        private static String modelName(JsonNode root, String filename) {
            var title = root.path("asset").path("extras").path("title");
            var name = title.isString() ? cleanName(title.asString(), MAX_MODEL_NAME) : "";
            if (name.isEmpty()) {
                var dot = filename.lastIndexOf('.');
                name = cleanName(dot > 0 ? filename.substring(0, dot) : filename, MAX_MODEL_NAME);
            }
            return name.isEmpty() ? "模型" : name;
        }

        private void collectNodes() {
            var meshCount = root.path("meshes").size();
            for (var index = 0; index < nodes.size(); index++) {
                var mesh = nodes.get(index).path("mesh").asInt(-1);
                if (mesh >= 0 && mesh < meshCount) {
                    parts.add(index);
                }
            }
            for (var skin : root.path("skins")) {
                for (var joint : skin.path("joints")) {
                    var node = joint.asInt(-1);
                    if (node >= 0 && node < nodes.size()) {
                        bones.add(node);
                    }
                }
            }
            var partSet = new HashSet<>(parts);
            for (var part : parts) {
                var parent = model.parent(part);
                // 挂载骨骼：非蒙皮部件的直接父节点，排除顶层节点与带网格的父节点（后者作为上级部件）
                if (!isSkinned(part)
                        && parent >= 0
                        && model.parent(parent) >= 0
                        && !partSet.contains(parent)) {
                    bones.add(parent);
                }
            }
            partNames = uniqueNames(parts, this::nodeName, "节点");
            boneNames = uniqueNames(new ArrayList<>(bones), this::nodeName, "节点");
            materialNames =
                    uniqueNames(
                            indices(root.path("materials").size()),
                            index -> root.path("materials").get(index).path("name").asString(""),
                            "材质");
            animationNames =
                    uniqueNames(
                            indices(root.path("animations").size()),
                            index -> root.path("animations").get(index).path("name").asString(""),
                            "动画");
        }

        private String nodeName(int index) {
            return nodes.get(index).path("name").asString("");
        }

        private boolean isSkinned(int node) {
            var skin = nodes.get(node).path("skin").asInt(-1);
            return skin >= 0 && skin < root.path("skins").size();
        }

        /** 材质、表情、面数与包围盒；同一部件的多个 primitive 合并去重。 */
        private void collectPrimitives() throws IOException {
            var materialCount = root.path("materials").size();
            for (var part : parts) {
                guard.run();
                var mesh = root.path("meshes").get(nodes.get(part).path("mesh").asInt());
                var materials = new LinkedHashSet<Integer>();
                var expressions = new LinkedHashSet<String>();
                long triangles = 0;
                for (var targetName : mesh.path("extras").path("targetNames")) {
                    var name = cleanName(targetName.asString(""), MAX_NODE_NAME);
                    if (!name.isEmpty()) {
                        var display =
                                expressionNames.computeIfAbsent(
                                        name.toLowerCase(Locale.ROOT), key -> name);
                        expressions.add(display);
                    }
                }
                for (var primitive : mesh.path("primitives")) {
                    var material = primitive.path("material").asInt(-1);
                    if (material >= 0 && material < materialCount) {
                        materials.add(material);
                    }
                    triangles += triangles(primitive);
                    includeBounds(part, primitive.path("attributes").path("POSITION").asInt(-1));
                }
                partMaterials.put(part, materials);
                partExpressions.put(part, expressions);
                partTriangles.put(part, triangles);
            }
        }

        /** TRIANGLES 模式按索引数或顶点数除以 3 计面数，其他模式不计面。 */
        private long triangles(JsonNode primitive) throws IOException {
            if (primitive.path("mode").asInt(MODE_TRIANGLES) != MODE_TRIANGLES) {
                return 0;
            }
            var indices = primitive.path("indices").asInt(-1);
            if (indices >= 0) {
                return model.count(indices) / 3;
            }
            var position = primitive.path("attributes").path("POSITION").asInt(-1);
            return position >= 0 ? model.count(position) / 3 : 0;
        }

        /** 用 POSITION 访问器的 min/max 八个角点变换到模型根空间，不解码顶点。 */
        private void includeBounds(int node, int positionAccessor) throws IOException {
            if (positionAccessor < 0) {
                return;
            }
            var accessor = model.accessor(positionAccessor);
            var min = bound(accessor, "min");
            var max = bound(accessor, "max");
            if (min == null || max == null) {
                return;
            }
            var world = model.world(node);
            for (var corner = 0; corner < 8; corner++) {
                var point =
                        GltfModel.transformPoint(
                                world,
                                (corner & 1) == 0 ? min[0] : max[0],
                                (corner & 2) == 0 ? min[1] : max[1],
                                (corner & 4) == 0 ? min[2] : max[2]);
                if (bboxMin == null) {
                    bboxMin = point.clone();
                    bboxMax = point.clone();
                }
                for (var axis = 0; axis < 3; axis++) {
                    bboxMin[axis] = Math.min(bboxMin[axis], point[axis]);
                    bboxMax[axis] = Math.max(bboxMax[axis], point[axis]);
                }
            }
        }

        /** 读取 min/max；归一化整数访问器给出原始整数值时按分量类型换算。 */
        private static double[] bound(JsonNode accessor, String field) {
            var values = accessor.path(field);
            if (!values.isArray() || values.size() < 3) {
                return null;
            }
            var divisor =
                    switch (accessor.path("componentType").asInt(-1)) {
                        case 5120 -> 127.0;
                        case 5121 -> 255.0;
                        case 5122 -> 32767.0;
                        case 5123 -> 65535.0;
                        default -> 1.0;
                    };
            var result = new double[3];
            for (var axis = 0; axis < 3; axis++) {
                result[axis] = values.get(axis).asDouble(0);
            }
            var normalized = accessor.path("normalized").asBoolean(false);
            var raw = false;
            for (var value : result) {
                raw |= Math.abs(value) > 1.0;
            }
            if (normalized && raw && divisor > 1.0) {
                for (var axis = 0; axis < 3; axis++) {
                    result[axis] = Math.max(result[axis] / divisor, -1.0);
                }
            }
            return result;
        }

        private double diagonal() {
            if (bboxMin == null) {
                return 0;
            }
            var dx = bboxMax[0] - bboxMin[0];
            var dy = bboxMax[1] - bboxMin[1];
            var dz = bboxMax[2] - bboxMin[2];
            return Math.sqrt(dx * dx + dy * dy + dz * dz);
        }

        // ---------- 驱动关系 ----------

        /** 动画中显著通道的目标节点：旋转相对首帧的最大角度、平移换算到根空间后的最大位移达到阈值。 */
        private Set<Integer> significantTargets(JsonNode animation, double diagonal)
                throws IOException {
            var samplers = animation.path("samplers");
            var targets = new HashSet<Integer>();
            for (var channel : animation.path("channels")) {
                guard.run();
                var target = channel.path("target");
                var node = target.path("node").asInt(-1);
                var path = target.path("path").asString("");
                if (node < 0
                        || node >= nodes.size()
                        || targets.contains(node)
                        || !("rotation".equals(path) || "translation".equals(path))) {
                    continue;
                }
                var samplerIndex = channel.path("sampler").asInt(-1);
                if (samplerIndex < 0 || samplerIndex >= samplers.size()) {
                    throw new IOException("glTF 动画通道引用的采样器不存在: " + samplerIndex);
                }
                var sampler = samplers.get(samplerIndex);
                var output = sampler.path("output").asInt(-1);
                var cubic = "CUBICSPLINE".equals(sampler.path("interpolation").asString(""));
                var values = model.readFloats(output);
                var components = model.components(output);
                var significant =
                        "rotation".equals(path)
                                ? rotationSignificant(values, components, cubic)
                                : translationSignificant(values, components, cubic, node, diagonal);
                if (significant) {
                    targets.add(node);
                }
            }
            return targets;
        }

        /** 旋转幅度按 2·acos(|q0·qi|) 计算；CUBICSPLINE 每个关键帧取三元组中间的值。 */
        private static boolean rotationSignificant(float[] values, int components, boolean cubic) {
            if (components != 4) {
                return false;
            }
            var step = cubic ? 3 : 1;
            var keys = values.length / 4 / step;
            if (keys < 2) {
                return false;
            }
            var first = quaternion(values, cubic ? 1 : 0);
            for (var key = 1; key < keys; key++) {
                var other = quaternion(values, key * step + (cubic ? 1 : 0));
                var dot = 0.0;
                for (var axis = 0; axis < 4; axis++) {
                    dot += first[axis] * other[axis];
                }
                var degrees = Math.toDegrees(2 * Math.acos(Math.min(1.0, Math.abs(dot))));
                if (degrees >= SIGNIFICANT_ROTATION_DEGREES) {
                    return true;
                }
            }
            return false;
        }

        private static double[] quaternion(float[] values, int element) {
            var result = new double[4];
            var length = 0.0;
            for (var axis = 0; axis < 4; axis++) {
                result[axis] = values[element * 4 + axis];
                length += result[axis] * result[axis];
            }
            length = Math.sqrt(length);
            if (length > 0) {
                for (var axis = 0; axis < 4; axis++) {
                    result[axis] /= length;
                }
            }
            return result;
        }

        /** 平移幅度：相对首帧的位移经父节点静止姿态变换到根空间后，与包围盒对角线的比例比较。 */
        private boolean translationSignificant(
                float[] values, int components, boolean cubic, int node, double diagonal) {
            if (components != 3 || diagonal <= 0) {
                return false;
            }
            var step = cubic ? 3 : 1;
            var offset = cubic ? 1 : 0;
            var keys = values.length / 3 / step;
            var parent = model.parent(node);
            var threshold = diagonal * SIGNIFICANT_TRANSLATION_RATIO;
            var base = offset * 3;
            for (var key = 1; key < keys; key++) {
                var element = (key * step + offset) * 3;
                double dx = values[element] - values[base];
                double dy = values[element + 1] - values[base + 1];
                double dz = values[element + 2] - values[base + 2];
                var delta =
                        parent >= 0
                                ? GltfModel.transformVector(model.world(parent), dx, dy, dz)
                                : new double[] {dx, dy, dz};
                var distance =
                        Math.sqrt(delta[0] * delta[0] + delta[1] * delta[1] + delta[2] * delta[2]);
                if (distance >= threshold) {
                    return true;
                }
            }
            return false;
        }

        /** 蒙皮部件的有效关节：JOINTS_0 中对应 WEIGHTS_0 大于阈值的关节节点（skin.joints 含全身骨骼，不能直接使用）。 */
        private Set<Integer> effectiveJoints(int part) throws IOException {
            var skin = root.path("skins").get(nodes.get(part).path("skin").asInt());
            var joints = skin.path("joints");
            var mesh = root.path("meshes").get(nodes.get(part).path("mesh").asInt());
            var result = new TreeSet<Integer>();
            for (var primitive : mesh.path("primitives")) {
                guard.run();
                var attributes = primitive.path("attributes");
                var jointAccessor = attributes.path("JOINTS_0").asInt(-1);
                var weightAccessor = attributes.path("WEIGHTS_0").asInt(-1);
                if (jointAccessor < 0 || weightAccessor < 0) {
                    continue;
                }
                if (model.components(jointAccessor) != 4 || model.components(weightAccessor) != 4) {
                    throw new IOException("glTF JOINTS_0 / WEIGHTS_0 必须为 VEC4");
                }
                var jointValues = model.readFloats(jointAccessor);
                var weightValues = model.readFloats(weightAccessor);
                if (jointValues.length != weightValues.length) {
                    throw new IOException("glTF JOINTS_0 与 WEIGHTS_0 元素数不一致");
                }
                for (var index = 0; index < jointValues.length; index++) {
                    if (weightValues[index] <= MIN_JOINT_WEIGHT) {
                        continue;
                    }
                    var joint = (int) jointValues[index];
                    if (joint >= 0 && joint < joints.size()) {
                        var node = joints.get(joint).asInt(-1);
                        if (node >= 0 && node < nodes.size()) {
                            result.add(node);
                        }
                    }
                }
            }
            return result;
        }

        // ---------- 章节化文本 ----------

        private void writeOverview(int animationCount) {
            begin("模型概览：" + modelName, 1);
            line(modelName + " 是 " + format.toUpperCase(Locale.ROOT) + " 格式的 3D 模型。");
            line(
                    "%s 包含 %d 个部件、%d 种材质、%d 个动画、%d 个表情、%d 根骨骼，共 %d 个三角面。"
                            .formatted(
                                    modelName,
                                    parts.size(),
                                    materialNames.size(),
                                    animationCount,
                                    expressionNames.size(),
                                    bones.size(),
                                    partTriangles.values().stream()
                                            .mapToLong(Long::longValue)
                                            .sum()));
            if (bboxMin != null) {
                line(modelName + " 的包围盒最小点为 " + point(bboxMin) + "，最大点为 " + point(bboxMax) + "。");
            }
            var generator =
                    cleanName(root.path("asset").path("generator").asString(""), MAX_NODE_NAME);
            if (!generator.isEmpty()) {
                line(modelName + " 由 " + generator + " 导出。");
            }
            listLines(
                    modelName + " 的部件",
                    parts.stream()
                            .map(part -> shortLabel(partNames.get(part), displayNames.parts()))
                            .toList());
            listLines(
                    modelName + " 的材质",
                    materialNames.values().stream()
                            .map(name -> shortLabel(name, displayNames.materials()))
                            .toList());
            listLines(
                    modelName + " 的动画",
                    animationNames.values().stream()
                            .map(name -> shortLabel(name, displayNames.animations()))
                            .toList());
            listLines(
                    modelName + " 的表情",
                    expressionNames.values().stream()
                            .map(name -> shortLabel(name, displayNames.expressions()))
                            .toList());
        }

        private void writeParts(
                Map<Integer, List<Integer>> drivenParts,
                Map<Integer, Set<Integer>> effectiveJoints) {
            var partSet = new HashSet<>(parts);
            for (var part : parts) {
                var name = qualified(partNames.get(part));
                var text = label(partNames.get(part), displayNames.parts());
                begin("部件：" + text, 2);
                fact(
                        text + " 是模型 " + modelName + " 的部件。",
                        name,
                        PART,
                        "属于",
                        PART_OF,
                        modelName,
                        MODEL);
                var parent = model.parent(part);
                if (!effectiveJoints.containsKey(part) && parent >= 0) {
                    if (partSet.contains(parent)) {
                        var parentName = qualified(partNames.get(parent));
                        fact(
                                text
                                        + " 挂载于部件 "
                                        + label(partNames.get(parent), displayNames.parts())
                                        + "。",
                                name,
                                PART,
                                "挂载于",
                                PART_OF,
                                parentName,
                                PART);
                    } else if (bones.contains(parent)) {
                        var boneName = qualified(boneNames.get(parent));
                        fact(
                                text + " 挂载于骨骼 " + boneName + "。",
                                name,
                                PART,
                                "挂载于",
                                PART_OF,
                                boneName,
                                BONE);
                    }
                }
                var joints = effectiveJoints.get(part);
                if (joints != null) {
                    line(text + " 是蒙皮网格，受 " + joints.size() + " 根骨骼影响。");
                }
                for (var material : partMaterials.get(part)) {
                    var rawMaterial = materialNames.get(material);
                    fact(
                            "部件 "
                                    + text
                                    + " 使用材质 "
                                    + label(rawMaterial, displayNames.materials())
                                    + "。",
                            name,
                            PART,
                            "使用",
                            USES_MATERIAL,
                            qualified(rawMaterial),
                            MATERIAL);
                }
                for (var expression : partExpressions.get(part)) {
                    var expressionName = qualified(expression);
                    fact(
                            text + " 具有表情 " + label(expression, displayNames.expressions()) + "。",
                            name,
                            PART,
                            "具有表情",
                            HAS_EXPRESSION,
                            expressionName,
                            EXPRESSION);
                }
                var triangles = partTriangles.get(part);
                if (triangles > 0) {
                    line(text + " 共有 " + triangles + " 个三角面。");
                }
                drivenParts.forEach(
                        (animation, list) -> {
                            if (list.contains(part)) {
                                var rawName = animationNames.get(animation);
                                var animationName = qualified(rawName);
                                fact(
                                        "动画 "
                                                + label(rawName, displayNames.animations())
                                                + " 驱动 "
                                                + text
                                                + "。",
                                        animationName,
                                        ANIMATION,
                                        "驱动",
                                        DRIVES,
                                        name,
                                        PART);
                            }
                        });
            }
        }

        private void writeBones() {
            for (var bone : bones) {
                var name = qualified(boneNames.get(bone));
                begin("骨骼：" + name, 2);
                fact(
                        name + " 是模型 " + modelName + " 的骨骼。",
                        name,
                        BONE,
                        "属于",
                        PART_OF,
                        modelName,
                        MODEL);
                var ancestor = model.parent(bone);
                while (ancestor >= 0 && !bones.contains(ancestor)) {
                    ancestor = model.parent(ancestor);
                }
                if (ancestor >= 0) {
                    var parentName = qualified(boneNames.get(ancestor));
                    fact(
                            name + " 是骨骼 " + parentName + " 的子骨骼。",
                            name,
                            BONE,
                            "属于",
                            PART_OF,
                            parentName,
                            BONE);
                }
            }
        }

        private void writeMaterials() {
            var materials = root.path("materials");
            for (var entry : materialNames.entrySet()) {
                var name = label(entry.getValue(), displayNames.materials());
                var material = materials.get(entry.getKey());
                begin("材质：" + name, 2);
                line(name + " 是模型 " + modelName + " 的材质。");
                var pbr = material.path("pbrMetallicRoughness");
                var color = pbr.path("baseColorFactor");
                var colorText =
                        color.isArray() && color.size() == 4
                                ? "("
                                        + number(color.get(0).asDouble(1))
                                        + ", "
                                        + number(color.get(1).asDouble(1))
                                        + ", "
                                        + number(color.get(2).asDouble(1))
                                        + ", "
                                        + number(color.get(3).asDouble(1))
                                        + ")"
                                : "(1, 1, 1, 1)";
                line(
                        "%s 的基础色为 %s，金属度 %s，粗糙度 %s%s。"
                                .formatted(
                                        name,
                                        colorText,
                                        number(pbr.path("metallicFactor").asDouble(1)),
                                        number(pbr.path("roughnessFactor").asDouble(1)),
                                        material.path("doubleSided").asBoolean(false)
                                                ? "，双面渲染"
                                                : ""));
                var users =
                        parts.stream()
                                .filter(part -> partMaterials.get(part).contains(entry.getKey()))
                                .count();
                line(name + " 被 " + users + " 个部件使用。");
            }
        }

        private void writeAnimations(JsonNode animations, Map<Integer, List<Integer>> drivenBones)
                throws IOException {
            for (var entry : animationNames.entrySet()) {
                var name = qualified(entry.getValue());
                var text = label(entry.getValue(), displayNames.animations());
                var animation = animations.get(entry.getKey());
                begin("动画：" + text, 2);
                var duration = duration(animation);
                line(
                        text
                                + " 是模型 "
                                + modelName
                                + " 的动画"
                                + (duration > 0 ? "，时长 " + number(duration) + " 秒" : "")
                                + "，包含 "
                                + animation.path("channels").size()
                                + " 个动画通道。");
                for (var bone : drivenBones.get(entry.getKey())) {
                    var boneName = qualified(boneNames.get(bone));
                    fact(
                            "动画 " + text + " 驱动骨骼 " + boneName + "。",
                            name,
                            ANIMATION,
                            "驱动",
                            DRIVES,
                            boneName,
                            BONE);
                }
            }
        }

        /** 时长取各采样器输入访问器的最大值（accessor.max），缺省为 0。 */
        private double duration(JsonNode animation) throws IOException {
            var result = 0.0;
            for (var sampler : animation.path("samplers")) {
                var input = sampler.path("input").asInt(-1);
                if (input < 0) {
                    continue;
                }
                var max = model.accessor(input).path("max");
                if (max.isArray() && max.size() > 0) {
                    result = Math.max(result, max.get(0).asDouble(0));
                }
            }
            return result;
        }

        private void writeExpressions() {
            for (var expression : expressionNames.values()) {
                var text = label(expression, displayNames.expressions());
                begin("表情：" + text, 2);
                line(text + " 是模型 " + modelName + " 的表情。");
                var owners =
                        parts.stream()
                                .filter(part -> partExpressions.get(part).contains(expression))
                                .map(part -> label(partNames.get(part), displayNames.parts()))
                                .toList();
                listLines("提供表情 " + text + " 的部件", owners);
            }
        }

        /** 文本标签：有显示名时为"挥手（{模型名}/Wave）"，否则为实体名；实体名保留在括号内，证据句仍含实体名。 */
        private String label(String rawName, Map<String, String> names) {
            var name = qualified(rawName);
            var display = displayName(rawName, names);
            return display == null ? name : display + "（" + name + "）";
        }

        /** 概览列表中的短标签：有显示名时为"挥手（Wave）"，否则为原名。 */
        private static String shortLabel(String rawName, Map<String, String> names) {
            var display = displayName(rawName, names);
            return display == null ? rawName : display + "（" + rawName + "）";
        }

        private static String displayName(String rawName, Map<String, String> names) {
            var value = names.get(rawName);
            if (value == null) {
                return null;
            }
            var cleaned = cleanName(value, MAX_DISPLAY_NAME);
            return cleaned.isEmpty() ? null : cleaned;
        }

        /** 部件与骨骼的唯一节点名：先部件后骨骼，各按节点下标升序，同一节点名只出现一次。 */
        private List<String> nodeNames() {
            var result = new LinkedHashSet<String>();
            parts.forEach(part -> result.add(partNames.get(part)));
            bones.forEach(bone -> result.add(boneNames.get(bone)));
            return List.copyOf(result);
        }

        /** 概要中的部件节点（D23），按节点下标升序。 */
        private List<ModelAssetProfile.PartNode> partNodes(
                Map<Integer, Set<Integer>> effectiveJoints) {
            var partSet = new HashSet<>(parts);
            // 挂载骨骼 → 挂载在其上的部件（同一骨骼多个部件时取下标最小者）
            var mountedParts = new LinkedHashMap<Integer, Integer>();
            for (var part : parts) {
                var mount = mountOf(part);
                if (mount >= 0 && !partSet.contains(mount)) {
                    mountedParts.putIfAbsent(mount, part);
                }
            }
            var result = new ArrayList<ModelAssetProfile.PartNode>(parts.size());
            for (var part : parts) {
                var parent = parentPart(part, partSet, mountedParts, effectiveJoints.get(part));
                result.add(
                        new ModelAssetProfile.PartNode(
                                partNames.get(part),
                                parent == null ? null : partNames.get(parent),
                                partMaterials.get(part).stream().map(materialNames::get).toList()));
            }
            return List.copyOf(result);
        }

        /** 非蒙皮部件的挂载节点（直接父节点）；蒙皮部件为 -1。 */
        private int mountOf(int part) {
            return isSkinned(part) ? -1 : model.parent(part);
        }

        /**
         * 上级部件：沿祖先节点向上，遇到带网格节点即为上级；遇到骨骼时取挂载在该骨骼上的部件，自身挂载骨骼除外。 每一步都在更高层的祖先上取得上级，不会成环。
         *
         * <p>蒙皮部件在节点树上通常直接挂在场景根下，改从有效关节的最近公共祖先骨骼起向上查找（含该骨骼本身）；
         * 没有有效关节或没有公共祖先时退回节点树。
         */
        private Integer parentPart(
                int part,
                Set<Integer> partSet,
                Map<Integer, Integer> mountedParts,
                Set<Integer> joints) {
            var anchor = joints == null ? -1 : commonAncestor(joints);
            if (anchor >= 0) {
                for (var bone = anchor; bone >= 0; bone = model.parent(bone)) {
                    var mounted = mountedParts.get(bone);
                    if (mounted != null && mounted != part) {
                        return mounted;
                    }
                }
                return null;
            }
            var own = mountOf(part);
            for (var ancestor = model.parent(part);
                    ancestor >= 0;
                    ancestor = model.parent(ancestor)) {
                if (partSet.contains(ancestor)) {
                    return ancestor;
                }
                if (ancestor != own) {
                    var mounted = mountedParts.get(ancestor);
                    if (mounted != null) {
                        return mounted;
                    }
                }
            }
            return null;
        }

        /** 节点集合的最近公共祖先（含节点自身）；集合为空或不在同一棵树上时为 -1。 */
        private int commonAncestor(Set<Integer> targets) {
            if (targets.isEmpty()) {
                return -1;
            }
            var first = targets.iterator().next();
            for (var candidate = first; candidate >= 0; candidate = model.parent(candidate)) {
                var shared = true;
                for (var target : targets) {
                    if (!isSelfOrAncestor(candidate, target)) {
                        shared = false;
                        break;
                    }
                }
                if (shared) {
                    return candidate;
                }
            }
            return -1;
        }

        private boolean isSelfOrAncestor(int ancestor, int node) {
            for (var current = node; current >= 0; current = model.parent(current)) {
                if (current == ancestor) {
                    return true;
                }
            }
            return false;
        }

        /**
         * "组成"一节（AAF-133 D18）：子模型数量行；不同名子模型各一句"包含"并生成 CONTAINS_MODEL 三元组，同名子模型合并为一句；
         * 与本模型同名的子模型只写文本不生成三元组；挂载说明行只写文本，挂载节点为空或不属于本模型时省略（D17）。
         */
        private void writeComposition(List<ModelComponent> components, List<String> nodeNames) {
            var children =
                    components.stream()
                            .map(
                                    component ->
                                            new ModelComponent(
                                                    cleanName(
                                                            component.modelName(), MAX_MODEL_NAME),
                                                    component.mountNode()))
                            .filter(component -> !component.modelName().isEmpty())
                            .toList();
            if (children.isEmpty()) {
                return;
            }
            var validNodes = new HashSet<>(nodeNames);
            var selfKey = modelName.toLowerCase(Locale.ROOT);
            begin("组成：" + modelName, 2);
            line(modelName + " 由 " + children.size() + " 个子模型组成。");
            for (var child : children) {
                var childName = child.modelName();
                if (childName.toLowerCase(Locale.ROOT).equals(selfKey)) {
                    uniqueLine(modelName + " 包含同名子模型 " + childName + "。");
                } else {
                    fact(
                            modelName + " 包含子模型 " + childName + "。",
                            modelName,
                            MODEL,
                            "包含",
                            CONTAINS_MODEL,
                            childName,
                            MODEL,
                            "3D 模型");
                }
                var mountNode = child.mountNode();
                if (mountNode != null && validNodes.contains(mountNode)) {
                    uniqueLine("子模型 " + childName + " 挂载于节点 " + qualified(mountNode) + "。");
                }
            }
        }

        private String qualified(String name) {
            return modelName + "/" + name;
        }

        // ---------- 文本与三元组写入 ----------

        private void begin(String title, int sectionLevel) {
            flush();
            heading = title;
            level = sectionLevel;
            continuation = 0;
            current = new StringBuilder(title);
            hasBody = false;
        }

        /** 追加一行；超过单节上限时以"（续N）"标题另起一节，一行不跨节。 */
        private void line(String text) {
            if (hasBody
                    && current.length() + 1 + text.length()
                            > ModelStructure.MAX_SECTION_CHARACTERS) {
                sections.add(new DocumentSection(current.toString(), level, Map.of()));
                continuation++;
                current = new StringBuilder(heading + "（续" + continuation + "）");
                hasBody = false;
            }
            current.append('\n').append(text);
            hasBody = true;
        }

        /** 列表按长度拆为多行，避免单行超过单节上限。 */
        private void listLines(String prefix, List<String> names) {
            if (names.isEmpty()) {
                return;
            }
            var builder = new StringBuilder();
            for (var name : names) {
                if (!builder.isEmpty() && builder.length() + name.length() > MAX_LIST_LINE) {
                    line(prefix + "：" + builder + "。");
                    builder.setLength(0);
                }
                if (!builder.isEmpty()) {
                    builder.append('、');
                }
                builder.append(name);
            }
            line(prefix + "：" + builder + "。");
        }

        /** 只写文本的一行，与关系句共用去重集合，同一行只写一次。 */
        private void uniqueLine(String text) {
            if (sentences.add(text)) {
                line(text);
            }
        }

        private void flush() {
            if (current != null && hasBody) {
                sections.add(new DocumentSection(current.toString(), level, Map.of()));
            }
            current = null;
            hasBody = false;
        }

        /** 写入一句关系并生成对应三元组；同一句只写一次，保证证据句全文唯一、三元组不重复。 */
        private void fact(
                String sentence,
                String subject,
                String subjectType,
                String predicate,
                String relation,
                String object,
                String objectType) {
            fact(
                    sentence,
                    subject,
                    subjectType,
                    predicate,
                    relation,
                    object,
                    objectType,
                    description(objectType, object));
        }

        /** 同上，客体描述由调用方给出（子模型的格式未知，描述用"3D 模型"）。 */
        private void fact(
                String sentence,
                String subject,
                String subjectType,
                String predicate,
                String relation,
                String object,
                String objectType,
                String objectDescription) {
            if (!sentences.add(sentence)) {
                return;
            }
            line(sentence);
            triples.add(
                    new ExtractedTriple(
                            subject,
                            subjectType,
                            null,
                            description(subjectType, subject),
                            predicate,
                            relation,
                            null,
                            object,
                            "ENTITY",
                            objectType,
                            null,
                            objectDescription,
                            sentence,
                            null,
                            null,
                            1.0,
                            null,
                            null,
                            Map.of("source", SOURCE_ATTRIBUTE)));
        }

        /** 实体描述；有显示名的部件、材质、动画、表情追加"，中文名 {显示名}"，便于中文检索。 */
        private String description(String type, String entityName) {
            var base = description(type);
            var prefix = modelName + "/";
            if (entityName == null || !entityName.startsWith(prefix)) {
                return base;
            }
            var rawName = entityName.substring(prefix.length());
            var display =
                    switch (type) {
                        case PART -> displayName(rawName, displayNames.parts());
                        case MATERIAL -> displayName(rawName, displayNames.materials());
                        case ANIMATION -> displayName(rawName, displayNames.animations());
                        case EXPRESSION -> displayName(rawName, displayNames.expressions());
                        default -> null;
                    };
            return display == null ? base : base + "，中文名 " + display;
        }

        private String description(String type) {
            return switch (type) {
                case MODEL -> format.toUpperCase(Locale.ROOT) + " 格式的 3D 模型";
                case PART -> "模型 " + modelName + " 的部件";
                case BONE -> "模型 " + modelName + " 的骨骼";
                case MATERIAL -> "模型 " + modelName + " 的材质";
                case ANIMATION -> "模型 " + modelName + " 的动画";
                default -> "模型 " + modelName + " 的表情";
            };
        }

        private static List<Integer> indices(int count) {
            var result = new ArrayList<Integer>(count);
            for (var index = 0; index < count; index++) {
                result.add(index);
            }
            return result;
        }

        /** 按顺序清洗名称；同一类型内清洗并转小写后重名者追加 {@code #下标}，空名用"前缀+下标"。 */
        private static Map<Integer, String> uniqueNames(
                List<Integer> indices, IntFunction<String> rawName, String fallbackPrefix) {
            var used = new HashSet<String>();
            var result = new LinkedHashMap<Integer, String>();
            for (var index : indices) {
                var base = cleanName(rawName.apply(index), MAX_NODE_NAME);
                if (base.isEmpty()) {
                    base = fallbackPrefix + index;
                }
                var name = base;
                while (!used.add(name.toLowerCase(Locale.ROOT))) {
                    name = name + "#" + index;
                }
                result.put(index, name);
            }
            return result;
        }
    }
}
