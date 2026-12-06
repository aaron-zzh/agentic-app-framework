package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;

import tools.jackson.databind.JsonNode;

/**
 * 某知识库某一版本的不可变本体快照。
 *
 * <p>规范化 JSON：所有对象的键按字典序排列、无空白，实体类型与关系类型数组按 code 排序，约束编码数组排序，null 字段照常输出。{@code digest = sha256(规范化
 * JSON 的 UTF-8 字节)}。快照含 versionNo，因此不同版本摘要必然不同。v20 触发器 {@code init_ai_knowledge_ontology_v20()}
 * 按同一形式拼接版本 1，两侧必须保持一致。
 *
 * @param entityTypeRedirects 非生效实体类型编码到其最终生效目标编码
 * @param relationTypeRedirects 已合并关系类型编码到其最终生效目标编码
 */
public record OntologySnapshot(
        Long knowledgeBaseId,
        UUID versionId,
        int versionNo,
        String digest,
        List<EntityTypeDef> entityTypes,
        List<RelationTypeDef> relationTypes,
        Map<String, String> entityTypeRedirects,
        Map<String, String> relationTypeRedirects) {

    private static final Comparator<EntityTypeDef> ENTITY_ORDER =
            Comparator.comparing(EntityTypeDef::code);
    private static final Comparator<RelationTypeDef> RELATION_ORDER =
            Comparator.comparing(RelationTypeDef::code);

    public OntologySnapshot {
        Objects.requireNonNull(knowledgeBaseId, "knowledgeBaseId");
        Objects.requireNonNull(versionId, "versionId");
        Objects.requireNonNull(digest, "digest");
        if (versionNo < 1) {
            throw new IllegalArgumentException("本体版本号必须从 1 开始: " + versionNo);
        }
        entityTypes = entityTypes.stream().sorted(ENTITY_ORDER).toList();
        relationTypes = relationTypes.stream().sorted(RELATION_ORDER).toList();
        entityTypeRedirects = Map.copyOf(entityTypeRedirects);
        relationTypeRedirects = Map.copyOf(relationTypeRedirects);
        requireUniqueCodes(entityTypes.stream().map(EntityTypeDef::code).toList());
        requireUniqueCodes(relationTypes.stream().map(RelationTypeDef::code).toList());
    }

    /** 由生效项构建快照并计算摘要。 */
    public static OntologySnapshot create(
            Long knowledgeBaseId,
            UUID versionId,
            int versionNo,
            List<EntityTypeDef> entityTypes,
            List<RelationTypeDef> relationTypes,
            Map<String, String> entityTypeRedirects,
            Map<String, String> relationTypeRedirects) {
        var draft =
                new OntologySnapshot(
                        knowledgeBaseId,
                        versionId,
                        versionNo,
                        "",
                        entityTypes,
                        relationTypes,
                        entityTypeRedirects,
                        relationTypeRedirects);
        return draft.withDigest(TrustedKnowledgeStore.sha256(draft.canonicalJson()));
    }

    /**
     * 解析版本表中存储的快照 JSON，并校验存储摘要与重新规范化后的摘要一致。
     *
     * @throws IllegalStateException 快照结构非法或摘要不一致
     */
    public static OntologySnapshot parse(
            Long knowledgeBaseId, UUID versionId, String storedDigest, String json) {
        JsonNode root;
        try {
            root = JsonUtils.readTree(json);
        } catch (RuntimeException failure) {
            throw new IllegalStateException("本体快照 JSON 非法: " + versionId, failure);
        }
        var entityTypes = new ArrayList<EntityTypeDef>();
        for (var node : root.path("entityTypes")) {
            entityTypes.add(
                    new EntityTypeDef(
                            UUID.fromString(node.path("id").asString()),
                            node.path("code").asString(),
                            node.path("name").asString(),
                            node.path("definition").asString(),
                            nullableText(node.path("parentCode")),
                            node.path("depth").asInt()));
        }
        var relationTypes = new ArrayList<RelationTypeDef>();
        for (var node : root.path("relationTypes")) {
            relationTypes.add(
                    new RelationTypeDef(
                            UUID.fromString(node.path("id").asString()),
                            node.path("code").asString(),
                            node.path("name").asString(),
                            node.path("definition").asString(),
                            textSet(node.path("subjectTypeCodes")),
                            textSet(node.path("objectTypeCodes")),
                            node.path("allowsEntityObject").asBoolean(),
                            node.path("allowsLiteralObject").asBoolean(),
                            node.path("symmetric").asBoolean(),
                            nullableText(node.path("inverseName"))));
        }
        var redirects = root.path("redirects");
        var parsed =
                new OntologySnapshot(
                        knowledgeBaseId,
                        versionId,
                        root.path("versionNo").asInt(),
                        storedDigest,
                        entityTypes,
                        relationTypes,
                        textMap(redirects.path("entityTypes")),
                        textMap(redirects.path("relationTypes")));
        var recomputed = TrustedKnowledgeStore.sha256(parsed.canonicalJson());
        if (!recomputed.equals(storedDigest)) {
            throw new IllegalStateException("本体快照摘要不一致: " + versionId);
        }
        return parsed;
    }

    public Optional<EntityTypeDef> entityType(String code) {
        return entityTypes.stream().filter(type -> type.code().equals(code)).findFirst();
    }

    public Optional<RelationTypeDef> relationType(String code) {
        return relationTypes.stream().filter(type -> type.code().equals(code)).findFirst();
    }

    /** 返回 code 自身及其全部后代类型（最多 3 层）；code 不是生效类型时返回空集合。 */
    public Set<String> withDescendants(String entityTypeCode) {
        if (entityType(entityTypeCode).isEmpty()) {
            return Set.of();
        }
        var children = new HashMap<String, List<String>>();
        for (var type : entityTypes) {
            if (type.parentCode() != null) {
                children.computeIfAbsent(type.parentCode(), key -> new ArrayList<>())
                        .add(type.code());
            }
        }
        var result = new LinkedHashSet<String>();
        var pending = new ArrayList<String>(List.of(entityTypeCode));
        while (!pending.isEmpty()) {
            var current = pending.removeLast();
            if (result.add(current)) {
                pending.addAll(children.getOrDefault(current, List.of()));
            }
        }
        return Set.copyOf(result);
    }

    /**
     * 实体类型过滤集合展开：生效编码（includeSubtypes 时含全部后代），再并上重定向到这些类型的旧类型编码，使回填收敛前仍挂旧类型的实例也能命中。非生效或未知编码忽略。
     */
    public Set<String> entityTypeFilterCodes(Set<String> codes, boolean includeSubtypes) {
        var expanded = new HashSet<String>();
        for (var code : codes) {
            if (includeSubtypes) {
                expanded.addAll(withDescendants(code));
            } else if (entityType(code).isPresent()) {
                expanded.add(code);
            }
        }
        return withRedirectSources(expanded, entityTypeRedirects);
    }

    /** 关系类型过滤集合展开：生效编码并上已合并到这些关系的旧编码；关系类型无层级，非生效或未知编码忽略。 */
    public Set<String> relationTypeFilterCodes(Set<String> codes) {
        var active = new HashSet<String>();
        for (var code : codes) {
            if (relationType(code).isPresent()) {
                active.add(code);
            }
        }
        return withRedirectSources(active, relationTypeRedirects);
    }

    private static Set<String> withRedirectSources(
            Set<String> targets, Map<String, String> redirects) {
        var result = new HashSet<String>(targets);
        redirects.forEach(
                (source, target) -> {
                    if (targets.contains(target)) {
                        result.add(source);
                    }
                });
        return Set.copyOf(result);
    }

    /** 判断 typeCode 是否为 allowedCode 本身或其后代；两者任一不是生效类型时返回 false。 */
    public boolean isSubtypeOf(String typeCode, String allowedCode) {
        if (entityType(allowedCode).isEmpty()) {
            return false;
        }
        var current = entityType(typeCode).orElse(null);
        for (var step = 0; current != null && step < OntologyHierarchy.MAX_DEPTH; step++) {
            if (current.code().equals(allowedCode)) {
                return true;
            }
            current =
                    current.parentCode() == null
                            ? null
                            : entityType(current.parentCode()).orElse(null);
        }
        return false;
    }

    /** 规范化 JSON，摘要与持久化都以此为准。 */
    public String canonicalJson() {
        var root = new TreeMap<String, Object>();
        root.put("versionNo", versionNo);
        root.put(
                "entityTypes",
                entityTypes.stream()
                        .map(
                                type -> {
                                    var item = new TreeMap<String, Object>();
                                    item.put("id", type.id().toString());
                                    item.put("code", type.code());
                                    item.put("name", type.name());
                                    item.put("definition", type.definition());
                                    item.put("parentCode", type.parentCode());
                                    item.put("depth", type.depth());
                                    return item;
                                })
                        .toList());
        root.put(
                "relationTypes",
                relationTypes.stream()
                        .map(
                                type -> {
                                    var item = new TreeMap<String, Object>();
                                    item.put("id", type.id().toString());
                                    item.put("code", type.code());
                                    item.put("name", type.name());
                                    item.put("definition", type.definition());
                                    item.put(
                                            "subjectTypeCodes",
                                            List.copyOf(new TreeSet<>(type.subjectTypeCodes())));
                                    item.put(
                                            "objectTypeCodes",
                                            List.copyOf(new TreeSet<>(type.objectTypeCodes())));
                                    item.put("allowsEntityObject", type.allowsEntityObject());
                                    item.put("allowsLiteralObject", type.allowsLiteralObject());
                                    item.put("symmetric", type.symmetric());
                                    item.put("inverseName", type.inverseName());
                                    return item;
                                })
                        .toList());
        var redirects = new TreeMap<String, Object>();
        redirects.put("entityTypes", new TreeMap<>(entityTypeRedirects));
        redirects.put("relationTypes", new TreeMap<>(relationTypeRedirects));
        root.put("redirects", redirects);
        var builder = new StringBuilder();
        writeCanonical(builder, root);
        return builder.toString();
    }

    private OntologySnapshot withDigest(String value) {
        return new OntologySnapshot(
                knowledgeBaseId,
                versionId,
                versionNo,
                value,
                entityTypes,
                relationTypes,
                entityTypeRedirects,
                relationTypeRedirects);
    }

    private static void requireUniqueCodes(List<String> codes) {
        if (new HashSet<>(codes).size() != codes.size()) {
            throw new IllegalArgumentException("本体快照存在重复编码");
        }
    }

    private static String nullableText(JsonNode node) {
        return node.isNull() || node.isMissingNode() ? null : node.asString();
    }

    private static Set<String> textSet(JsonNode node) {
        var values = new TreeSet<String>();
        for (var item : node) {
            values.add(item.asString());
        }
        return values;
    }

    private static Map<String, String> textMap(JsonNode node) {
        var values = new TreeMap<String, String>();
        for (var entry : node.properties()) {
            values.put(entry.getKey(), entry.getValue().asString());
        }
        return values;
    }

    /** 不依赖全局 JsonMapper 配置的确定性序列化：只支持快照用到的 Map、List、字符串、整数、布尔与 null。 */
    private static void writeCanonical(StringBuilder out, Object value) {
        switch (value) {
            case null -> out.append("null");
            case String text -> writeString(out, text);
            case Integer number -> out.append(number);
            case Boolean flag -> out.append(flag);
            case Map<?, ?> map -> {
                out.append('{');
                var first = true;
                for (var entry : map.entrySet()) {
                    if (!first) {
                        out.append(',');
                    }
                    first = false;
                    writeString(out, (String) entry.getKey());
                    out.append(':');
                    writeCanonical(out, entry.getValue());
                }
                out.append('}');
            }
            case List<?> list -> {
                out.append('[');
                for (var index = 0; index < list.size(); index++) {
                    if (index > 0) {
                        out.append(',');
                    }
                    writeCanonical(out, list.get(index));
                }
                out.append(']');
            }
            default ->
                    throw new IllegalArgumentException(
                            "快照规范化不支持的类型: " + value.getClass().getName());
        }
    }

    /** 与 PostgreSQL to_json(text) 的转义规则一致：引号、反斜杠与控制字符转义，其余字符原样输出。 */
    private static void writeString(StringBuilder out, String text) {
        out.append('"');
        for (var index = 0; index < text.length(); index++) {
            var ch = text.charAt(index);
            switch (ch) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\b' -> out.append("\\b");
                case '\f' -> out.append("\\f");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> {
                    if (ch < 0x20) {
                        out.append("\\u%04x".formatted((int) ch));
                    } else {
                        out.append(ch);
                    }
                }
            }
        }
        out.append('"');
    }
}
