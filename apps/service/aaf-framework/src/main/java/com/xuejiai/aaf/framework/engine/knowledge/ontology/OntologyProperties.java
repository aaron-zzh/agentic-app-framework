package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 知识库本体平台默认配置（{@code aaf.knowledge.ontology.*}）；知识库级覆盖写在 {@code ai_knowledge_ontology.settings}。
 *
 * <ul>
 *   <li>{@code maxActiveEntityTypes} / {@code maxActiveRelationTypes}：生效项容量上限，达到后阻止自动生效与片段登记，保证
 *       strict schema 枚举规模可控（#12203 实测 1600 枚举仍被接受，瓶颈在 token，维持 64 / 96）
 *   <li>{@code minOccurrences} / {@code minDocuments}：候选自动生效阈值；文档数阈值取配置值与已发布文档数的较小值
 *   <li>{@code autoMapMaxDistance} / {@code judgeMaxDistance}：候选归一的余弦距离分档，不超过前者直接映射，介于两者之间送模型判断
 * </ul>
 */
@ConfigurationProperties(prefix = "aaf.knowledge.ontology")
public record OntologyProperties(
        int maxActiveEntityTypes,
        int maxActiveRelationTypes,
        int minOccurrences,
        int minDocuments,
        double autoMapMaxDistance,
        double judgeMaxDistance) {

    public OntologyProperties {
        if (maxActiveEntityTypes <= 0) maxActiveEntityTypes = 64;
        if (maxActiveRelationTypes <= 0) maxActiveRelationTypes = 96;
        if (minOccurrences <= 0) minOccurrences = 5;
        if (minDocuments <= 0) minDocuments = 2;
        if (autoMapMaxDistance <= 0) autoMapMaxDistance = 0.08;
        if (judgeMaxDistance <= 0) judgeMaxDistance = 0.20;
        if (autoMapMaxDistance > judgeMaxDistance) {
            throw new IllegalArgumentException("autoMapMaxDistance 不能大于 judgeMaxDistance");
        }
    }
}
