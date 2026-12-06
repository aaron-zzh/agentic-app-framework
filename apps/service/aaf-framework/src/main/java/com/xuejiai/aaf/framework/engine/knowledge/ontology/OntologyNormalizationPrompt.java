package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.xuejiai.aaf.common.util.JsonUtils;

/**
 * 本体候选归一的固定输出契约。可编辑的系统与用户 Prompt 存于提示词模板（{@code aaf.knowledge.ontology-normalization.*}）。
 *
 * <p>契约版本写入 run 并计入入库 fingerprint；修改输出结构（字段、action 取值）时同步升版本。
 */
public final class OntologyNormalizationPrompt {

    public static final String OUTPUT_CONTRACT_VERSION = "knowledge-ontology-mapping-v1";
    public static final String STRUCTURED_OUTPUT_FORMAT_VERSION = "ontology-mapping-json-schema-v1";
    public static final String OUTPUT_SCHEMA_NAME = "submit_ontology_mappings";

    /** 计量阶段编码。 */
    public static final String STAGE = "knowledge-ontology-normalization";

    public static final String SAME = "SAME";
    public static final String SUSPECT = "SUSPECT";
    public static final String NEW = "NEW";
    public static final Set<String> ACTIONS = Set.of(SAME, SUSPECT, NEW);

    /** 单次模型同义判断最多包含的候选数。 */
    public static final int MAX_BATCH_SIZE = 20;

    /** 每个候选交给模型比较的最近项数（生效项与候选混合，不含反向名称展开项）。 */
    public static final int MAX_NEAREST = 5;

    public static final int MAX_RESPONSE_LENGTH = 200 * MAX_BATCH_SIZE;

    public static final String OUTPUT_INSTRUCTIONS =
            """
            按给定 JSON Schema 直接输出一个 JSON 对象，决策列表放在 decisions 字段中；本次不调用任何工具，上文若要求调用 submit_ontology_mappings 工具，以本条为准。
            输入 items 中每一项包含 key、candidate 和该候选自己的 nearest；各项相互独立，只能在本项 nearest 中选择。nearest 中 inverse 为 true 的项表示某关系的反向写法。
            decisions 必须为每个输入 key 各返回一条，且只能包含 key、action、targetKey 三个字段，不得返回解释或其他字段。
            每条决策必须严格遵守以下组合：
            - SAME：候选与本项 nearest 中某一项明确表达同一种实体类型或同一种关系；targetKey 必须是该项的 targetKey。
            - SUSPECT：候选与本项 nearest 中某一项含义高度重叠但无法确认是否相同；targetKey 必须是该项的 targetKey。
            - NEW：候选与本项 nearest 中各项均不相同；targetKey 必须是 JSON null。

            正确示例：
            {"decisions":[{"key":"n0","action":"SAME","targetKey":"t1"},{"key":"n1","action":"NEW","targetKey":null}]}

            错误示例：
            {"key":"n1","action":"NEW","targetKey":""}
            {"key":"n0","action":"SAME","targetKey":"其他项的 targetKey"}
            {"key":"n0","action":"SUSPECT","targetKey":null}

            提交前必须自检：key 与输入一一对应；SAME 与 SUSPECT 有且仅有本项 nearest 中的 targetKey；NEW 有且仅有 JSON null。
            """
                    .strip();

    /** 结构化输出 JSON Schema：严格约束字段与 action 枚举，targetKey 可空。 */
    public static final String OUTPUT_SCHEMA = buildOutputSchema();

    private OntologyNormalizationPrompt() {}

    private static String buildOutputSchema() {
        var properties = new LinkedHashMap<String, Object>();
        properties.put("key", Map.of("type", "string"));
        properties.put("action", Map.of("type", "string", "enum", List.of(SAME, SUSPECT, NEW)));
        properties.put("targetKey", Map.of("type", List.of("string", "null")));

        var decision = new LinkedHashMap<String, Object>();
        decision.put("type", "object");
        decision.put("properties", properties);
        decision.put("required", List.copyOf(properties.keySet()));
        decision.put("additionalProperties", false);

        var root = new LinkedHashMap<String, Object>();
        root.put("type", "object");
        root.put("properties", Map.of("decisions", Map.of("type", "array", "items", decision)));
        root.put("required", List.of("decisions"));
        root.put("additionalProperties", false);
        return JsonUtils.toJsonString(root);
    }
}
