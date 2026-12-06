package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * 本体快照中的生效关系类型。
 *
 * @param subjectTypeCodes 主体允许的实体类型编码（含其后代），空集合表示不限
 * @param objectTypeCodes ENTITY 客体允许的实体类型编码（含其后代），空集合表示不限
 * @param inverseName 可逆关系的反向名称；对称关系必须为 null
 */
public record RelationTypeDef(
        UUID id,
        String code,
        String name,
        String definition,
        Set<String> subjectTypeCodes,
        Set<String> objectTypeCodes,
        boolean allowsEntityObject,
        boolean allowsLiteralObject,
        boolean symmetric,
        String inverseName) {

    public RelationTypeDef {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(code, "code");
        Objects.requireNonNull(name, "name");
        Objects.requireNonNull(definition, "definition");
        subjectTypeCodes = subjectTypeCodes == null ? Set.of() : Set.copyOf(subjectTypeCodes);
        objectTypeCodes = objectTypeCodes == null ? Set.of() : Set.copyOf(objectTypeCodes);
        if (!allowsEntityObject && !allowsLiteralObject) {
            throw new IllegalArgumentException("关系类型至少允许一种客体: " + code);
        }
        if (symmetric && inverseName != null) {
            throw new IllegalArgumentException("对称关系不能有反向名称: " + code);
        }
    }
}
