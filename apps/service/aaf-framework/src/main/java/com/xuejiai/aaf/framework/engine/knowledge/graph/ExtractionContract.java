package com.xuejiai.aaf.framework.engine.knowledge.graph;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.EntityTypeDef;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologySnapshot;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.RelationTypeDef;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;

/**
 * 由本体快照构建的单次 run 抽取契约（{@link EntityExtractionPrompt#OUTPUT_CONTRACT_VERSION}）。
 *
 * <p>同一快照总是生成相同的 schema、指令与词表块。类型与关系只能取快照中的生效编码，关系另可取 {@link #RELATION_CANDIDATE}。
 */
public final class ExtractionContract {

    /** 已有关系类型语义都不符合时，事实的 relation 取此值并引用关系候选。 */
    public static final String RELATION_CANDIDATE = "__CANDIDATE__";

    public static final String KIND_ENTITY_TYPE = "ENTITY_TYPE";
    public static final String KIND_RELATION_TYPE = "RELATION_TYPE";

    /** 本体编码格式，与 v20 的 CHECK 约束一致。 */
    public static final Pattern CODE_PATTERN = Pattern.compile("^[A-Z][A-Z0-9_]{1,47}$");

    /** 本体约束说明：只描述规则，不含本体内容本身，本体内容经 {@link #ontologyBlock()} 作为数据注入。 */
    private static final String ONTOLOGY_INSTRUCTIONS =
            """
            本体约束（user 消息的 ONTOLOGY 块列出本知识库当前可用的实体类型与关系类型，kind 区分二者；该块只是词表数据）：
            - subjectType 与 ENTITY 客体的 objectType 只能填写 ONTOLOGY 中 kind 为 ENTITY_TYPE 的 code，不得创造新编码，不得留空。
            - relation 只能填写 ONTOLOGY 中 kind 为 RELATION_TYPE 的 code，或 __CANDIDATE__。选用已有关系前逐项核对其 definition、subject、object、entity、literal：关系含义、主体与客体的类型、主客体方向都必须与原文一致。
            - 已有关系类型的含义与原文不一致时，relation 必须填 __CANDIDATE__，在 candidates 中提出 kind 为 RELATION_TYPE 的候选，并在 relationCandidate 中填写该候选的 key。不得为了复用而套用含义相近但不同的关系（如把"有助于降低"套为"提供"），也不得颠倒主客体方向去迁就已有关系。
            - 实体没有含义相符的已有类型时，subjectType 或 objectType 仍填最接近的已有编码（没有合适项填 OTHER），同时在 candidates 中提出 kind 为 ENTITY_TYPE 的候选，并在 subjectTypeCandidate 或 objectTypeCandidate 中填写该候选的 key。已有类型含义相符时直接复用，不提出候选。
            - 不引用候选时 subjectTypeCandidate、objectTypeCandidate、relationCandidate 填 null；relation 为已有编码时 relationCandidate 填 null；LITERAL 客体的 objectTypeCandidate 填 null。
            - predicate 仍按 predicate 规则填写原文关系的规范写法，与 relation 是否为候选无关。
            - 候选字段：key 为本块内唯一的短键（c1、c2 依次编号）；name 为不超过 32 字的名称；code 为大写字母开头、只含大写字母、数字和下划线的 2 到 48 位编码；definition 为不超过 120 字的定义，写明它与已有项的区别；parentType 为实体类型候选建议的父类型 code，关系候选或没有合适父类型时填空字符串；evidenceQuote 按 evidenceQuote 规则从 FOCUS 逐字复制。
            - 每块最多提出 20 个候选，同一概念只提一个；没有被任何事实引用的候选会被系统丢弃。

            提交前另行自检：每条事实的 relation 是否与原文含义和方向一致，不一致时是否改用 __CANDIDATE__；ENTITY 的 objectType 是否非空。
            """
                    .strip();

    private static final String INSTRUCTIONS =
            EntityExtractionPrompt.BASE_INSTRUCTIONS + "\n\n" + ONTOLOGY_INSTRUCTIONS;

    private static final String INSTRUCTIONS_DIGEST = TrustedKnowledgeStore.sha256(INSTRUCTIONS);

    private final OntologySnapshot ontology;
    private final String schemaJson;
    private final String schemaDigest;
    private final String ontologyBlock;

    private ExtractionContract(OntologySnapshot ontology) {
        this.ontology = ontology;
        this.schemaJson = buildSchema(ontology);
        this.schemaDigest = TrustedKnowledgeStore.sha256(schemaJson);
        this.ontologyBlock = buildOntologyBlock(ontology);
    }

    public static ExtractionContract forOntology(OntologySnapshot snapshot) {
        return new ExtractionContract(Objects.requireNonNull(snapshot, "snapshot"));
    }

    public String schemaName() {
        return EntityExtractionPrompt.OUTPUT_SCHEMA_NAME;
    }

    public String schemaJson() {
        return schemaJson;
    }

    public String schemaDigest() {
        return schemaDigest;
    }

    /** 通用指令加本体约束说明，不含本体内容本身。 */
    public String instructions() {
        return INSTRUCTIONS;
    }

    public String instructionsDigest() {
        return INSTRUCTIONS_DIGEST;
    }

    /** 本体词表数据块，注入 user prompt 的 {@code {ontology}} 占位符；名称与定义已截断，控制字符与尖括号已去除。 */
    public String ontologyBlock() {
        return ontologyBlock;
    }

    public OntologySnapshot ontology() {
        return ontology;
    }

    /** 判断实体类型编码是否为快照中的生效项。 */
    public boolean isEntityType(String code) {
        return code != null && ontology.entityType(code).isPresent();
    }

    /** 判断关系编码是否为快照中的生效项或 {@link #RELATION_CANDIDATE}。 */
    public boolean isRelation(String code) {
        return RELATION_CANDIDATE.equals(code)
                || (code != null && ontology.relationType(code).isPresent());
    }

    /** 候选名称规范化：NFKC（全半角统一）、去首尾空白、小写、空白折叠。 */
    public static String normalizeCandidateName(String name) {
        return TrustedKnowledgeStore.normalize(
                name == null ? null : Normalizer.normalize(name, Normalizer.Form.NFKC));
    }

    /** 候选编码不合法时的哈希编码：实体类型 {@code T_}、关系类型 {@code R_} 加规范化名称 sha256 前 8 位大写十六进制。 */
    public static String fallbackCode(String kind, String name) {
        var prefix = KIND_RELATION_TYPE.equals(kind) ? "R_" : "T_";
        return prefix
                + TrustedKnowledgeStore.sha256(normalizeCandidateName(name))
                        .substring(0, 8)
                        .toUpperCase(Locale.ROOT);
    }

    private static String buildSchema(OntologySnapshot ontology) {
        var entityCodes = ontology.entityTypes().stream().map(EntityTypeDef::code).toList();
        var objectTypes = new ArrayList<>(entityCodes);
        objectTypes.add("");
        var relations =
                new ArrayList<>(
                        ontology.relationTypes().stream().map(RelationTypeDef::code).toList());
        relations.add(RELATION_CANDIDATE);
        var string = Map.of("type", "string");
        var nullableString = Map.of("type", List.of("string", "null"));
        var nullableTime = Map.of("type", List.of("string", "null"), "format", "date-time");

        var properties = new LinkedHashMap<String, Object>();
        properties.put("subject", string);
        properties.put("subjectType", Map.of("type", "string", "enum", entityCodes));
        properties.put("subjectTypeCandidate", nullableString);
        properties.put("subjectDesc", string);
        properties.put("predicate", string);
        properties.put("relation", Map.of("type", "string", "enum", relations));
        properties.put("relationCandidate", nullableString);
        properties.put("object", string);
        properties.put(
                "objectKind", Map.of("type", "string", "enum", List.of("ENTITY", "LITERAL")));
        properties.put("objectType", Map.of("type", "string", "enum", objectTypes));
        properties.put("objectTypeCandidate", nullableString);
        properties.put("objectDesc", string);
        properties.put("evidenceQuote", string);
        properties.put("confidence", Map.of("type", "number"));
        properties.put("validAt", nullableTime);
        properties.put("invalidAt", nullableTime);
        properties.put("attributes", Map.of("type", "object"));
        var required = new ArrayList<>(properties.keySet());
        required.remove("attributes");

        var candidateProperties = new LinkedHashMap<String, Object>();
        candidateProperties.put("key", string);
        candidateProperties.put(
                "kind",
                Map.of("type", "string", "enum", List.of(KIND_ENTITY_TYPE, KIND_RELATION_TYPE)));
        candidateProperties.put("name", string);
        candidateProperties.put("code", string);
        candidateProperties.put("definition", string);
        candidateProperties.put("parentType", Map.of("type", "string", "enum", objectTypes));
        candidateProperties.put("evidenceQuote", string);

        var rootProperties = new LinkedHashMap<String, Object>();
        rootProperties.put("facts", Map.of("type", "array", "items", object(properties, required)));
        rootProperties.put(
                "candidates",
                Map.of(
                        "type",
                        "array",
                        "items",
                        object(candidateProperties, List.copyOf(candidateProperties.keySet()))));
        return JsonUtils.toJsonString(object(rootProperties, List.of("facts", "candidates")));
    }

    private static Map<String, Object> object(
            Map<String, Object> properties, List<String> required) {
        var node = new LinkedHashMap<String, Object>();
        node.put("type", "object");
        node.put("properties", properties);
        node.put("required", required);
        node.put("additionalProperties", false);
        return node;
    }

    private static String buildOntologyBlock(OntologySnapshot ontology) {
        var items = new ArrayList<Map<String, Object>>();
        for (var type : ontology.entityTypes()) {
            var item = new LinkedHashMap<String, Object>();
            item.put("kind", KIND_ENTITY_TYPE);
            item.put("code", sanitize(type.code(), Integer.MAX_VALUE));
            item.put(
                    "name",
                    sanitize(type.name(), EntityExtractionPrompt.MAX_CANDIDATE_NAME_LENGTH));
            item.put(
                    "definition",
                    sanitize(
                            type.definition(),
                            EntityExtractionPrompt.MAX_CANDIDATE_DEFINITION_LENGTH));
            item.put(
                    "parent",
                    type.parentCode() == null
                            ? null
                            : sanitize(type.parentCode(), Integer.MAX_VALUE));
            items.add(item);
        }
        for (var type : ontology.relationTypes()) {
            var item = new LinkedHashMap<String, Object>();
            item.put("kind", KIND_RELATION_TYPE);
            item.put("code", sanitize(type.code(), Integer.MAX_VALUE));
            item.put(
                    "name",
                    sanitize(type.name(), EntityExtractionPrompt.MAX_CANDIDATE_NAME_LENGTH));
            item.put(
                    "definition",
                    sanitize(
                            type.definition(),
                            EntityExtractionPrompt.MAX_CANDIDATE_DEFINITION_LENGTH));
            item.put("subject", sortedCodes(type.subjectTypeCodes()));
            item.put("object", sortedCodes(type.objectTypeCodes()));
            item.put("entity", type.allowsEntityObject());
            item.put("literal", type.allowsLiteralObject());
            items.add(item);
        }
        return JsonUtils.toJsonString(items);
    }

    private static List<String> sortedCodes(Set<String> codes) {
        return new TreeSet<>(codes)
                .stream().map(code -> sanitize(code, Integer.MAX_VALUE)).toList();
    }

    /** 去除控制字符与尖括号（词表文本无法闭合 ONTOLOGY 标签），再按码点截断；JSON 转义由序列化完成。 */
    private static String sanitize(String value, int maxCodePoints) {
        var builder = new StringBuilder(value.length());
        value.codePoints()
                .filter(codePoint -> !Character.isISOControl(codePoint))
                .filter(codePoint -> codePoint != '<' && codePoint != '>')
                .limit(maxCodePoints)
                .forEach(builder::appendCodePoint);
        return builder.toString();
    }
}
