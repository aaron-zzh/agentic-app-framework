package com.xuejiai.aaf.module.knowledge.domain;

import java.util.UUID;

import org.hibernate.annotations.Immutable;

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
 * 知识库事实（后台只读视图 {@code ai_knowledge_fact_admin_v}）。
 *
 * <p>事实表主键为 UUID，不可更改；后台 CRUD 主键 {@code id} 映射表上的 {@code row_no}，UUID 主键映射为 {@link #stableId}。
 * 视图含全部事实，{@link #isCurrent} 标记是否存在有效断言，判定条件与 {@code KnowledgeFactQueryService} 一致；客体展示值为实体名称或字面值。
 */
@Getter
@Setter
@Entity
@Immutable
@Table(name = "ai_knowledge_fact_admin_v")
@AttributeOverride(
        name = "createTime",
        column = @Column(name = "created_at", insertable = false, updatable = false))
@AttributeOverride(
        name = "updateTime",
        column = @Column(name = "updated_at", insertable = false, updatable = false))
public class KnowledgeFactRow extends BaseEntity {

    @Column(name = "stable_id", nullable = false, insertable = false, updatable = false)
    private UUID stableId;

    @CrudReference(
            targetResource = "knowledge.knowledge-base",
            capabilities = ReferenceCapability.READ)
    @Column(name = "knowledge_base_id", nullable = false, insertable = false, updatable = false)
    private Long knowledgeBaseId;

    @Column(name = "subject_name", insertable = false, updatable = false)
    private String subjectName;

    /** 主体实体类型 ID（{@code ai_knowledge_entity_type.id}），供关系筛选。 */
    @Column(name = "subject_type_id", insertable = false, updatable = false)
    private Long subjectTypeId;

    @Column(name = "subject_type_name", insertable = false, updatable = false)
    private String subjectTypeName;

    /** 关系类型 ID（{@code ai_knowledge_relation_type.id}）；未归类事实为空。 */
    @Column(name = "relation_type_id", insertable = false, updatable = false)
    private Long relationTypeId;

    @Column(name = "relation_code", insertable = false, updatable = false)
    private String relationCode;

    @Column(name = "relation_name", insertable = false, updatable = false)
    private String relationName;

    @Column(name = "predicate_text", insertable = false, updatable = false)
    private String predicateText;

    /** CLASSIFIED / UNCLASSIFIED */
    @Column(name = "classification", insertable = false, updatable = false)
    private String classification;

    /** ENTITY / LITERAL */
    @Column(name = "object_kind", insertable = false, updatable = false)
    private String objectKind;

    /** 客体展示值：实体客体为实体名称，字面值客体为字面值。 */
    @Column(name = "object_display", insertable = false, updatable = false)
    private String objectDisplay;

    @Column(name = "object_type_id", insertable = false, updatable = false)
    private Long objectTypeId;

    @Column(name = "object_type_name", insertable = false, updatable = false)
    private String objectTypeName;

    @Column(name = "confidence", insertable = false, updatable = false)
    private Double confidence;

    /** 是否当前有效：存在有效断言，判定条件与 {@code KnowledgeFactQueryService} 一致。 */
    @Column(name = "is_current", insertable = false, updatable = false)
    private Boolean isCurrent;
}
