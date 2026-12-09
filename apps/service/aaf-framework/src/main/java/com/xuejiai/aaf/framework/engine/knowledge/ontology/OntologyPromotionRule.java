package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.Map;
import java.util.UUID;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractionContract;

/** 候选自动生效的纯函数判定：阈值与小库规则、容量、过期，以及新项编码的冲突保护。{@link OntologyEvolutionService} 在本体行锁内按此结果改写项表与候选。 */
public final class OntologyPromotionRule {

    private OntologyPromotionRule() {}

    /** 自动生效阈值；文档数阈值在判定时取与已发布文档数的较小值。 */
    public record Thresholds(int minOccurrences, int minDocuments) {

        /**
         * 平台默认值叠加知识库级覆盖（{@code ai_knowledge_ontology.settings} 中正整数的 minOccurrences /
         * minDocuments）。
         */
        public static Thresholds of(OntologyProperties properties, String settingsJson) {
            var minOccurrences = properties.minOccurrences();
            var minDocuments = properties.minDocuments();
            if (settingsJson != null && !settingsJson.isBlank()) {
                var settings = JsonUtils.readTree(settingsJson);
                minOccurrences =
                        positiveOr(settings.path("minOccurrences").asInt(0), minOccurrences);
                minDocuments = positiveOr(settings.path("minDocuments").asInt(0), minDocuments);
            }
            return new Thresholds(minOccurrences, minDocuments);
        }

        private static int positiveOr(int value, int fallback) {
            return value > 0 ? value : fallback;
        }
    }

    public enum Outcome {
        /** 达到阈值且容量允许 */
        PROMOTE,
        /** 达到阈值但生效项已达容量，保持 OBSERVING 并写 blocked_reason */
        BLOCKED_CAPACITY,
        /** 未达阈值，保持 OBSERVING */
        OBSERVE,
        /** 支持全部失效：没有已发布支持、没有进行中 run 的支持且首个 run 已终结 */
        EXPIRE
    }

    /**
     * @param occurrences 当前已发布代际下的出现次数
     * @param documents 当前已发布代际下的覆盖文档数
     * @param pendingSupport 是否仍有未终结 run 的支持行
     * @param firstRunFinished 首个 run 是否已终结
     * @param publishedDocuments 知识库已发布文档数
     * @param capacityAvailable 同 kind 生效项是否低于容量上限
     */
    public static Outcome evaluate(
            int occurrences,
            int documents,
            boolean pendingSupport,
            boolean firstRunFinished,
            int publishedDocuments,
            Thresholds thresholds,
            boolean capacityAvailable) {
        if (occurrences == 0) {
            return !pendingSupport && firstRunFinished ? Outcome.EXPIRE : Outcome.OBSERVE;
        }
        var requiredDocuments = Math.min(thresholds.minDocuments(), publishedDocuments);
        if (occurrences < thresholds.minOccurrences() || documents < requiredDocuments) {
            return Outcome.OBSERVE;
        }
        return capacityAvailable ? Outcome.PROMOTE : Outcome.BLOCKED_CAPACITY;
    }

    /** 同 kind 已有项（任意状态）的编码引用。 */
    public record ItemRef(UUID id, boolean active) {}

    /** 新项编码判定结果。 */
    public sealed interface CodeDecision {
        /** 使用该编码新建生效项 */
        record Use(String code) implements CodeDecision {}

        /** 编码已被同 kind 生效项占用，候选置为 MAPPED 指向该项 */
        record MapTo(UUID itemId) implements CodeDecision {}

        /** 建议编码与哈希编码都被非生效项占用，本次不生效 */
        record Conflict() implements CodeDecision {}
    }

    /**
     * 编码冲突保护：建议编码被生效项占用时映射到该项；被非生效项占用时改用 {@link ExtractionContract#fallbackCode} 哈希编码，哈希编码再按同一规则判定。
     *
     * @param itemsByCode 同 kind 已有项（含本次演进中新建的项），按编码索引
     */
    public static CodeDecision resolveCode(
            String kind,
            String codeSuggestion,
            String normalizedName,
            Map<String, ItemRef> itemsByCode) {
        var suggested = itemsByCode.get(codeSuggestion);
        if (suggested == null) {
            return new CodeDecision.Use(codeSuggestion);
        }
        if (suggested.active()) {
            return new CodeDecision.MapTo(suggested.id());
        }
        var hashCode = ExtractionContract.fallbackCode(kind, normalizedName);
        var hashed = itemsByCode.get(hashCode);
        if (hashed == null) {
            return new CodeDecision.Use(hashCode);
        }
        return hashed.active() ? new CodeDecision.MapTo(hashed.id()) : new CodeDecision.Conflict();
    }
}
