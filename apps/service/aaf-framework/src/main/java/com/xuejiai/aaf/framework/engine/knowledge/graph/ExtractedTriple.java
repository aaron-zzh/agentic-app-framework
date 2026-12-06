package com.xuejiai.aaf.framework.engine.knowledge.graph;

import java.time.Instant;
import java.util.Locale;
import java.util.Map;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * LLM 从单个焦点块抽取的事实候选，证据只能引用焦点块。
 *
 * @param subjectType 主体实体类型编码，须为本体快照中的生效编码
 * @param subjectTypeCandidate 主体类型候选引用键（{@code candidates[].key}），无候选为 null
 * @param relation 生效关系类型编码，或 {@link ExtractionContract#RELATION_CANDIDATE}
 * @param relationCandidate 关系候选引用键，{@code relation} 为候选时必填
 * @param objectType ENTITY 客体的实体类型编码，LITERAL 为空字符串
 * @param objectTypeCandidate 客体类型候选引用键，LITERAL 必须为 null
 */
public record ExtractedTriple(
        String subject,
        @JsonProperty("subjectType") String subjectType,
        @JsonProperty("subjectTypeCandidate") String subjectTypeCandidate,
        @JsonProperty("subjectDesc") String subjectDescription,
        String predicate,
        String relation,
        @JsonProperty("relationCandidate") String relationCandidate,
        String object,
        @JsonProperty("objectKind") String objectKind,
        @JsonProperty("objectType") String objectType,
        @JsonProperty("objectTypeCandidate") String objectTypeCandidate,
        @JsonProperty("objectDesc") String objectDescription,
        String evidenceQuote,
        Integer startOffset,
        Integer endOffset,
        Double confidence,
        Instant validAt,
        Instant invalidAt,
        Map<String, Object> attributes) {

    public ExtractedTriple {
        objectKind = objectKind == null ? null : objectKind.trim().toUpperCase(Locale.ROOT);
        attributes = attributes == null ? Map.of() : Map.copyOf(attributes);
    }
}
