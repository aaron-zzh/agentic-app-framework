package com.xuejiai.aaf.framework.engine.knowledge.graph;

import java.util.Set;

/**
 * 焦点块事实抽取中与本体无关的固定契约：版本、长度上限与通用指令。
 *
 * <p>类型与关系的枚举、JSON Schema 与本体词表由 {@link ExtractionContract} 按 run 冻结的本体快照构建。
 */
public final class EntityExtractionPrompt {

    public static final String OUTPUT_CONTRACT_VERSION = "knowledge-fact-schema-v9";
    public static final String OUTPUT_SCHEMA_NAME = "submit_facts";
    public static final int MAX_FACTS_PER_CHUNK = 100;
    public static final int MAX_RESPONSE_LENGTH = 1_000_000;
    public static final int MAX_NAME_LENGTH = 500;
    public static final int MAX_DESCRIPTION_LENGTH = 2_000;
    public static final int MAX_EVIDENCE_LENGTH = 4_000;
    public static final int MAX_ATTRIBUTES_LENGTH = 16_384;
    public static final int MAX_ATTRIBUTE_COUNT = 64;

    /** LITERAL 客体去首尾空白后的最大字符数。 */
    public static final int MAX_LITERAL_LENGTH = 32;

    /** LITERAL 客体不得包含的句子分隔字符；半角句点和逗号不计入，避免误伤 7.0、1,000。 */
    public static final String LITERAL_SENTENCE_DELIMITERS = "。！？；，!?;\n\r";

    /** 单个焦点块最多保留的本体候选数，超出部分按"引用不存在的候选"处理。 */
    public static final int MAX_CANDIDATES_PER_CHUNK = 20;

    /** 候选名称与本体项显示名的最大字符数。 */
    public static final int MAX_CANDIDATE_NAME_LENGTH = 32;

    /** 候选定义与注入词表定义的最大字符数。 */
    public static final int MAX_CANDIDATE_DEFINITION_LENGTH = 120;

    /** 候选引用键的最大字符数。 */
    public static final int MAX_CANDIDATE_KEY_LENGTH = 16;

    public static final Set<String> REQUIRED_FIELDS =
            Set.of(
                    "subject",
                    "subjectType",
                    "subjectTypeCandidate",
                    "subjectDesc",
                    "predicate",
                    "relation",
                    "relationCandidate",
                    "object",
                    "objectKind",
                    "objectType",
                    "objectTypeCandidate",
                    "objectDesc",
                    "evidenceQuote",
                    "confidence");

    public static final Set<String> OPTIONAL_FIELDS = Set.of("validAt", "invalidAt", "attributes");

    public static final Set<String> CANDIDATE_FIELDS =
            Set.of("key", "kind", "name", "code", "definition", "parentType", "evidenceQuote");

    public static final Set<String> RESERVED_ATTRIBUTE_KEYS =
            Set.of(
                    "assertionId",
                    "factId",
                    "evidenceId",
                    "validAt",
                    "invalidAt",
                    "recordedAt",
                    "expiredAt",
                    "expirationReason",
                    "referenceTime",
                    "knowledgeBaseId",
                    "documentId",
                    "sourceId",
                    "runId");

    /** 与本体无关的通用指令：objectKind 判定、LITERAL 短值、predicate 规范化、证据与时态规则。 */
    public static final String BASE_INSTRUCTIONS =
            """
            按给定 JSON Schema 直接输出一个 JSON 对象，事实列表放在 facts 字段中，本体候选放在 candidates 字段中；没有可验证事实时输出空 facts 数组，没有候选时输出空 candidates 数组；本次不调用任何工具，上文若要求调用 submit_facts，以本条为准。

            必须先判断 objectKind，再填写 objectType 和 objectDesc：
            - objectKind 是二选一字段，值只能是 ENTITY 或 LITERAL；CONCEPT、PRODUCT 等类型编码只能写在 subjectType 或 objectType 中，绝不能写进 objectKind。
            - 可独立识别、可作为知识图谱节点复用的对象使用 ENTITY；ENTITY 的 objectType 必须填写 ONTOLOGY 中的实体类型编码，不得为空字符串，objectDesc 填写简洁说明。
            - 数值（可带单位）、日期或时间、版本号、状态值、布尔值、短属性值使用 LITERAL；LITERAL 的 objectType 和 objectDesc 必须严格返回空字符串 ""，不得填写 OTHER、类型名称或任何说明。
            - LITERAL 的 object 最长 32 个字符，且不得是句子：不得包含。！？；，!?; 或换行。整句描述必须拆成实体加关系表达；无法拆分时不抽取该事实。超长或含句子标点的 LITERAL 会被系统直接丢弃。
            - 不得出现 objectKind="LITERAL" 但 objectType 或 objectDesc 非空的组合。

            正确示例：
            - {"object":"Spring Boot","objectKind":"ENTITY","objectType":"TECHNOLOGY","objectDesc":"Java 应用开发框架"}
            - {"object":"视网膜病变","objectKind":"ENTITY","objectType":"CONCEPT","objectDesc":"糖尿病并发症之一"}
            - {"object":"0.13","objectKind":"LITERAL","objectType":"","objectDesc":""}
            - {"object":"7.0 mmol/L","objectKind":"LITERAL","objectType":"","objectDesc":""}
            错误示例：
            - {"object":"视网膜病变","objectKind":"CONCEPT","objectType":"CONCEPT","objectDesc":"糖尿病并发症之一"}（objectKind 填了类型编码，应为 ENTITY）
            - {"object":"视网膜病变","objectKind":"ENTITY","objectType":"","objectDesc":"糖尿病并发症之一"}（ENTITY 的 objectType 不能为空字符串）
            - {"object":"0.13","objectKind":"LITERAL","objectType":"OTHER","objectDesc":"版本号"}（LITERAL 的 objectType 和 objectDesc 必须为空字符串）
            - {"object":"患者应在医生指导下长期坚持低糖饮食并定期复查。","objectKind":"LITERAL","objectType":"","objectDesc":""}（整句不能作为 LITERAL，应拆为"低糖饮食"等实体加关系，无法拆分则不抽取）

            predicate 规则：
            - ENTITY 客体的 predicate 使用 2 到 6 个字的规范动词或动词短语，表达主体与客体之间的关系本身，如：引发、属于、包含、用于、治疗、预防、位于、负责、依赖、提供。
            - LITERAL 客体的 predicate 使用 2 到 6 个字的属性名，如：频率、剂量、数值、日期、版本、状态、时长。
            - 同一种关系在不同句子中使用同一写法，优先选用上面列出的常用写法。"会导致""可能引起""诱发"等统一写"引发"。
            - 不得包含情态词或程度词（可能、会、能够、应、应该、建议、通常、一般、容易）。原文带有这类限定时，predicate 写去掉限定后的关系，并在 attributes.modality 中记录：可能类写 "possible"，建议或应该类写 "recommended"，通常或一般类写 "usual"。
            - 不得使用"的作用是""核心问题是""主要表现为""建议频率"这类描述性短语，必须改写为具体关系，必要时把描述中的名词作为客体。
            正确示例：
            - 原文"糖尿病可能引发视网膜病变"：{"subject":"糖尿病","predicate":"引发","object":"视网膜病变","attributes":{"modality":"possible"}}
            - 原文"二甲双胍的作用是降低血糖"：{"subject":"二甲双胍","predicate":"降低","object":"血糖"}
            - 原文"建议每周运动 3 次"：{"subject":"运动","predicate":"频率","object":"每周 3 次","objectKind":"LITERAL","attributes":{"modality":"recommended"}}
            错误示例：
            - {"subject":"糖尿病","predicate":"可能引发","object":"视网膜病变"}（情态词应移到 attributes.modality）
            - {"subject":"二甲双胍","predicate":"作用是","object":"降低血糖"}（描述性短语，应改为"降低"加客体"血糖"）

            evidenceQuote 规则（事实与候选相同）：
            - 必须从 FOCUS 中逐字复制一段连续原文，不得引用 CONTEXT_ONLY 或 ONTOLOGY，不得改写、概括、补字、删字或拼接不相邻的片段。
            - 原文中的 Markdown 标记（如 **、#、-、>、`）、空格（含中文与数字之间的空格）、全角或半角标点、换行都必须原样保留，不得删除或替换。
            - 优先引用能支撑该事实的最短完整句或分句；无法确定原文准确写法时，改为引用更短、能确保逐字一致的连续片段。
            - 系统会用 evidenceQuote 在 FOCUS 中定位原文并计算字符区间，原文找不到的事实或候选会被直接丢弃。

            validAt 和 invalidAt 只能是 ISO-8601 UTC 时间（如 2025-12-31T00:00:00Z）或 null；原文时间无法确定到具体时刻时填 null，不得填写“年底”“前”等中文描述或空字符串。
            attributes 可省略；需要时只放 FOCUS 中明确出现的补充属性，以及上文规定的 modality。

            提交前逐条自检：objectKind 是否只为 ENTITY 或 LITERAL；LITERAL 是否为不超过 32 字符的短值而非句子；predicate 是否为不含情态词的规范写法；evidenceQuote 是否能在 FOCUS 中原样找到。
            """
                    .strip();

    private EntityExtractionPrompt() {}
}
