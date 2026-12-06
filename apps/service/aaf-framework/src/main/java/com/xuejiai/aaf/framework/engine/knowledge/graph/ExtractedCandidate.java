package com.xuejiai.aaf.framework.engine.knowledge.graph;

/**
 * 模型在单个焦点块中提出的本体候选，证据只能引用焦点块，字符区间由系统计算。
 *
 * @param key 本块内引用键，如 c1
 * @param kind ENTITY_TYPE 或 RELATION_TYPE
 * @param parentType 实体类型候选建议的父类型编码，可为空字符串
 */
public record ExtractedCandidate(
        String key,
        String kind,
        String name,
        String code,
        String definition,
        String parentType,
        String evidenceQuote,
        Integer startOffset,
        Integer endOffset) {}
