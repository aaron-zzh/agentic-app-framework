package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.List;
import java.util.Set;

/**
 * 系统本体片段：结构化导入器声明所需的实体类型与关系类型，按编码判定是否已登记。
 *
 * @param source 声明方，如 {@code gltf-importer/v1}，写入日志与版本 change_summary
 */
public record OntologyFragment(
        String source, List<EntityTypeDecl> entityTypes, List<RelationTypeDecl> relationTypes) {

    public OntologyFragment {
        entityTypes = entityTypes == null ? List.of() : List.copyOf(entityTypes);
        relationTypes = relationTypes == null ? List.of() : List.copyOf(relationTypes);
    }

    /** 实体类型声明；parentCode 为 null 表示根类型，父类型必须已生效或在同一片段中声明。 */
    public record EntityTypeDecl(String code, String name, String definition, String parentCode) {}

    /** 关系类型声明；subjectTypeCodes / objectTypeCodes 为空集合表示该角色不限。 */
    public record RelationTypeDecl(
            String code,
            String name,
            String definition,
            Set<String> subjectTypeCodes,
            Set<String> objectTypeCodes,
            boolean allowsEntityObject,
            boolean allowsLiteralObject,
            boolean symmetric,
            String inverseName) {

        public RelationTypeDecl {
            subjectTypeCodes = subjectTypeCodes == null ? Set.of() : Set.copyOf(subjectTypeCodes);
            objectTypeCodes = objectTypeCodes == null ? Set.of() : Set.copyOf(objectTypeCodes);
        }
    }
}
