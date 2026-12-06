package com.xuejiai.aaf.module.knowledge.vo;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * 知识库当前事实分页（键集分页）。
 *
 * @param ontologyVersionNo 展开过滤条件所用的当前本体版本号
 * @param nextCursor 没有下一页时为 null
 */
public record KnowledgeFactPageVO(
        int ontologyVersionNo, List<FactVO> items, String nextCursor) {

    /**
     * @param relationCode 未归类事实为 null
     * @param object 字面值事实为 null
     */
    public record FactVO(
            UUID factId,
            EntityRefVO subject,
            String relationCode,
            String predicateText,
            EntityRefVO object,
            String literal,
            double confidence,
            Set<Integer> ontologyVersionNos,
            Set<UUID> evidenceIds) {}

    public record EntityRefVO(UUID id, String name, String typeCode) {}
}
