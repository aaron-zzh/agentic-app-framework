package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.Objects;
import java.util.UUID;

/**
 * 本体快照中的生效实体类型。
 *
 * @param parentCode 父类型编码，根类型为 null
 * @param depth 层级深度，根为 1，最大 {@link OntologyHierarchy#MAX_DEPTH}
 */
public record EntityTypeDef(
        UUID id, String code, String name, String definition, String parentCode, int depth) {

    public EntityTypeDef {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(code, "code");
        Objects.requireNonNull(name, "name");
        Objects.requireNonNull(definition, "definition");
        if (depth < 1 || depth > OntologyHierarchy.MAX_DEPTH) {
            throw new IllegalArgumentException("实体类型深度越界: " + code + "=" + depth);
        }
    }
}
