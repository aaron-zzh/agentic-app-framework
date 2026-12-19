package com.xuejiai.aaf.framework.engine.document;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SchemaRegistryConfig;
import com.networknt.schema.SpecificationVersion;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 文档结构校验（document-tech.md「组件」中的 DocValidator）：内容层按类型的 {@code contentSchema}、视图层按 {@code
 * layoutsSchema} 校验（JSON Schema，未写 {@code $schema} 时按 2020-12），不合法抛 {@link DocValidationException}
 * 并附字段级问题。
 *
 * <p>类型未声明 schema 的层、文档没有的层不校验。{@code format} 只作注解不作断言（2020-12 默认），因此 {@code doc-ref}
 * 等自定义格式不影响结果。编译后的 schema 按 schema 内容缓存；类型文档改了 schema 即是新的键。
 *
 * <p>未包含：ID 唯一、对象大小上限（见 {@link DocObjectWriter}）、类型字段校验，随后续任务补齐。
 */
@Component
public class DocValidator {

    /** 一次至多返回的问题数，避免整份不合法的内容返回过多问题。 */
    static final int MAX_ISSUES = 20;

    /** 缓存的 schema 数上限，超过时整体清空（类型文档数量有限，正常不会触达）。 */
    private static final int MAX_CACHED_SCHEMAS = 256;

    private final JsonMapper jsonMapper;
    private final SchemaRegistry registry;
    private final Map<String, Schema> schemas = new ConcurrentHashMap<>();

    public DocValidator(JsonMapper jsonMapper) {
        this.jsonMapper = jsonMapper;
        this.registry =
                SchemaRegistry.withDefaultDialect(
                        SpecificationVersion.DRAFT_2020_12,
                        builder ->
                                builder.schemaRegistryConfig(
                                        SchemaRegistryConfig.builder()
                                                .locale(Locale.SIMPLIFIED_CHINESE)
                                                .build()));
    }

    /**
     * 校验内容层与视图层。
     *
     * @param typeName 类型名，用于提示
     * @param contentSchema 类型的内容层 schema，为空则不校验内容层
     * @param layoutsSchema 类型的视图层 schema，为空则不校验视图层
     * @param content 内容层，为空则不校验
     * @param layouts 视图层，为空则不校验
     * @throws DocValidationException 任一层不合法
     */
    public void validate(
            String typeName,
            Object contentSchema,
            Object layoutsSchema,
            Object content,
            Object layouts) {
        var issues = new ArrayList<DocValidationIssue>();
        collect("content", contentSchema, content, issues);
        collect("layouts", layoutsSchema, layouts, issues);
        if (issues.isEmpty()) {
            return;
        }
        var first = issues.getFirst();
        throw new DocValidationException(
                "文档不符合类型「%s」的结构：%s %s %s%s"
                        .formatted(
                                typeName,
                                "content".equals(first.layer()) ? "内容层" : "视图层",
                                first.path(),
                                first.message(),
                                issues.size() > 1 ? "（共 " + issues.size() + " 处）" : ""),
                issues);
    }

    private void collect(
            String layer, Object schemaValue, Object value, List<DocValidationIssue> issues) {
        if (schemaValue == null || value == null || issues.size() >= MAX_ISSUES) {
            return;
        }
        var schema = schemaOf(schemaValue);
        JsonNode node = jsonMapper.valueToTree(value);
        for (var error : schema.validate(node)) {
            if (issues.size() >= MAX_ISSUES) {
                return;
            }
            issues.add(
                    new DocValidationIssue(
                            layer,
                            String.valueOf(error.getInstanceLocation()),
                            error.getMessage()));
        }
    }

    private Schema schemaOf(Object schemaValue) {
        var key = jsonMapper.writeValueAsString(schemaValue);
        var cached = schemas.get(key);
        if (cached != null) {
            return cached;
        }
        if (schemas.size() >= MAX_CACHED_SCHEMAS) {
            schemas.clear();
        }
        JsonNode schemaNode = jsonMapper.valueToTree(schemaValue);
        var schema = registry.getSchema(schemaNode);
        schemas.put(key, schema);
        return schema;
    }
}
