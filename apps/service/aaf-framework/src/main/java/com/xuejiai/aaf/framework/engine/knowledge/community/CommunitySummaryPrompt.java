package com.xuejiai.aaf.framework.engine.knowledge.community;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.xuejiai.aaf.common.util.JsonUtils;

/** 社区摘要的结构化输出契约与校验。 */
public final class CommunitySummaryPrompt {

    public static final String OUTPUT_SCHEMA_NAME = "submit_community_summary";

    /** 输出契约版本：契约变化时计入提示词指纹，使旧摘要版本不再复用。 */
    public static final String OUTPUT_CONTRACT_VERSION = "community-summary-v1";

    public static final int TITLE_MAX_LENGTH = 30;
    public static final int SUMMARY_MAX_LENGTH = 400;
    public static final int MAX_KEY_ENTITIES = 10;

    public static final String OUTPUT_SCHEMA = schema();

    private CommunitySummaryPrompt() {}

    /** 社区摘要结构化输出。 */
    public record CommunitySummaryOutput(
            String title, String summary, List<String> keyEntities, Double rating) {}

    /** 校验后的摘要内容。 */
    public record SummaryContent(
            String title, String summary, List<String> keyEntities, Double rating) {}

    /**
     * 校验结构化输出：标题与摘要折叠空白并截断，核心实体只保留输入中出现过的名称（去重、最多 {@link #MAX_KEY_ENTITIES} 个），评分限制在 0～10；标题或摘要为空时返回
     * null。
     */
    public static SummaryContent sanitize(CommunitySummaryOutput output, Set<String> knownNames) {
        if (output == null) {
            return null;
        }
        var title = truncate(clean(output.title()), TITLE_MAX_LENGTH);
        var summary = truncate(clean(output.summary()), SUMMARY_MAX_LENGTH);
        if (title.isEmpty() || summary.isEmpty()) {
            return null;
        }
        var keyEntities = new LinkedHashSet<String>();
        if (output.keyEntities() != null) {
            for (var value : output.keyEntities()) {
                var name = clean(value);
                if (!name.isEmpty() && knownNames.contains(name)) {
                    keyEntities.add(name);
                }
                if (keyEntities.size() >= MAX_KEY_ENTITIES) {
                    break;
                }
            }
        }
        var rating = output.rating();
        if (rating != null) {
            rating = rating.isNaN() ? null : Math.max(0d, Math.min(10d, rating));
        }
        return new SummaryContent(title, summary, List.copyOf(keyEntities), rating);
    }

    private static String clean(String value) {
        return value == null ? "" : value.replaceAll("\\s+", " ").strip();
    }

    private static String truncate(String value, int maxCodePoints) {
        if (value.codePointCount(0, value.length()) <= maxCodePoints) {
            return value;
        }
        return value.substring(0, value.offsetByCodePoints(0, maxCodePoints));
    }

    /** 字段按声明顺序输出，保证 schema 文本在不同 JVM 间稳定。 */
    private static String schema() {
        var properties = new LinkedHashMap<String, Object>();
        properties.put("title", Map.of("type", "string"));
        properties.put("summary", Map.of("type", "string"));
        var array = new LinkedHashMap<String, Object>();
        array.put("type", "array");
        array.put("items", Map.of("type", "string"));
        properties.put("keyEntities", array);
        properties.put("rating", Map.of("type", "number"));
        var root = new LinkedHashMap<String, Object>();
        root.put("type", "object");
        root.put("properties", properties);
        root.put("required", List.of("title", "summary", "keyEntities", "rating"));
        root.put("additionalProperties", false);
        return JsonUtils.toJsonString(root);
    }
}
