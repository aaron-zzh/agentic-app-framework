package com.xuejiai.aaf.module.knowledge.domain;

import java.util.UUID;

import org.hibernate.annotations.Formula;
import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.SQLDelete;

import com.xuejiai.aaf.common.model.BaseEntity;
import com.xuejiai.aaf.framework.crud.reference.CrudReference;
import com.xuejiai.aaf.framework.crud.reference.ReferenceCapability;

import jakarta.persistence.AttributeOverride;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

/**
 * 知识库关系类型（后台只读视图）。
 *
 * <p>CRUD 主键为 {@code row_id}；UUID 列 {@code id} 是业务键与事实外键目标，映射为 {@link #stableId}。主体/客体类型约束以逗号分隔的编码展示。
 */
@Getter
@Setter
@Entity
@Immutable
@Table(name = "ai_knowledge_relation_type")
@AttributeOverride(name = "id", column = @Column(name = "row_id"))
@AttributeOverride(
        name = "createTime",
        column = @Column(name = "created_at", insertable = false, updatable = false))
@AttributeOverride(name = "updateTime", column = @Column(name = "updated_at"))
@SQLDelete(
        sql =
                "UPDATE ai_knowledge_relation_type SET deleted = true, delete_time = CURRENT_TIMESTAMP"
                        + " WHERE row_id = ?")
public class KnowledgeRelationType extends BaseEntity {

    @Column(name = "id", nullable = false, insertable = false, updatable = false)
    private UUID stableId;

    @CrudReference(
            targetResource = "knowledge.knowledge-base",
            capabilities = ReferenceCapability.READ)
    @Column(name = "knowledge_base_id", nullable = false, insertable = false, updatable = false)
    private Long knowledgeBaseId;

    @Column(name = "code", insertable = false, updatable = false)
    private String code;

    @Column(name = "display_name", insertable = false, updatable = false)
    private String displayName;

    @Column(name = "definition", insertable = false, updatable = false)
    private String definition;

    @Column(name = "allows_entity_object", insertable = false, updatable = false)
    private Boolean allowsEntityObject;

    @Column(name = "allows_literal_object", insertable = false, updatable = false)
    private Boolean allowsLiteralObject;

    @Column(name = "is_symmetric", insertable = false, updatable = false)
    private Boolean symmetric;

    @Column(name = "inverse_display_name", insertable = false, updatable = false)
    private String inverseDisplayName;

    /** 主体类型约束编码，逗号分隔；为空表示不限。 */
    @Formula(
            "(select string_agg(t.code, ',') from ai_knowledge_relation_type_constraint c"
                    + " join ai_knowledge_entity_type t on t.id = c.entity_type_id"
                    + " where c.relation_type_id = id and c.role = 'SUBJECT')")
    private String subjectTypeCodes;

    /** 客体类型约束编码，逗号分隔；为空表示不限。 */
    @Formula(
            "(select string_agg(t.code, ',') from ai_knowledge_relation_type_constraint c"
                    + " join ai_knowledge_entity_type t on t.id = c.entity_type_id"
                    + " where c.relation_type_id = id and c.role = 'OBJECT')")
    private String objectTypeCodes;

    /** DEFAULT / AUTO / PROPOSAL / ADMIN / SYSTEM */
    @Column(name = "source", insertable = false, updatable = false)
    private String source;

    /** ACTIVE / MERGED / DELETED */
    @Column(name = "status", insertable = false, updatable = false)
    private String status;

    /** 合并后的重定向目标编码；删除的关系为空。 */
    @Formula("(select r.code from ai_knowledge_relation_type r where r.id = redirect_to_id)")
    private String redirectToCode;

    @Column(name = "introduced_version_no", insertable = false, updatable = false)
    private Integer introducedVersionNo;

    @Column(name = "changed_version_no", insertable = false, updatable = false)
    private Integer changedVersionNo;
}
