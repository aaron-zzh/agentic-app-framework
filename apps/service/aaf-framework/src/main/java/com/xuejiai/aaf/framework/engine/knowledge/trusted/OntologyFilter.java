package com.xuejiai.aaf.framework.engine.knowledge.trusted;

import java.util.Set;

import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologySnapshot;

/**
 * 按本体过滤事实：实体类型编码匹配主体或客体实体，关系类型编码匹配事实关系；两者同时给出时取交集，均为空表示不过滤。
 *
 * @param includeSubtypes 实体类型是否展开到后代类型
 */
public record OntologyFilter(
        Set<String> entityTypeCodes, Set<String> relationTypeCodes, boolean includeSubtypes) {

    public OntologyFilter {
        entityTypeCodes = entityTypeCodes == null ? Set.of() : Set.copyOf(entityTypeCodes);
        relationTypeCodes = relationTypeCodes == null ? Set.of() : Set.copyOf(relationTypeCodes);
    }

    /** 按当前快照展开为实例表可直接比对的编码集合（含重定向到目标的旧编码）。 */
    public Resolved resolve(OntologySnapshot snapshot) {
        return new Resolved(
                !entityTypeCodes.isEmpty(),
                snapshot.entityTypeFilterCodes(entityTypeCodes, includeSubtypes),
                !relationTypeCodes.isEmpty(),
                snapshot.relationTypeFilterCodes(relationTypeCodes));
    }

    /**
     * 展开后的过滤集合。
     *
     * @param entityFiltered 是否按实体类型过滤；为 true 且集合为空表示无可命中类型
     * @param relationFiltered 是否按关系类型过滤；为 true 且集合为空表示无可命中关系
     */
    public record Resolved(
            boolean entityFiltered,
            Set<String> entityTypeCodes,
            boolean relationFiltered,
            Set<String> relationTypeCodes) {

        /** 请求的编码全部不是生效类型时不必查询。 */
        public boolean matchesNothing() {
            return (entityFiltered && entityTypeCodes.isEmpty())
                    || (relationFiltered && relationTypeCodes.isEmpty());
        }
    }
}
