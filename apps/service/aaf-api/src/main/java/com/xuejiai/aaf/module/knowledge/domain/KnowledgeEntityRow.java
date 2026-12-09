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
 * 知识库实体（后台只读视图 {@code ai_knowledge_entity_admin_v}）。
 *
 * <p>实体表主键为 UUID，被证据、事实与 Neo4j 投影引用，不可更改；后台 CRUD 主键 {@code id} 映射表上的 {@code row_no}，UUID 主键映射为
 * {@link #stableId}。视图排除已合并实体，租户列取自所属知识库，实体由抽取与回填维护，JPA 只读。
 */
@Getter
@Setter
@Entity
@Immutable
@Table(name = "ai_knowledge_entity_admin_v")
@AttributeOverride(
        name = "createTime",
        column = @Column(name = "created_at", insertable = false, updatable = false))
@AttributeOverride(
        name = "updateTime",
        column = @Column(name = "updated_at", insertable = false, updatable = false))
public class KnowledgeEntityRow extends BaseEntity {

    @Column(name = "stable_id", nullable = false, insertable = false, updatable = false)
    private UUID stableId;

    @CrudReference(
            targetResource = "knowledge.knowledge-base",
            capabilities = ReferenceCapability.READ)
    @Column(name = "knowledge_base_id", nullable = false, insertable = false, updatable = false)
    private Long knowledgeBaseId;

    @Column(name = "canonical_name", insertable = false, updatable = false)
    private String canonicalName;

    /** 实体类型 ID（{@code ai_knowledge_entity_type.id}），供关系筛选。 */
    @Column(name = "entity_type_id", insertable = false, updatable = false)
    private Long entityTypeId;

    @Column(name = "entity_type_code", insertable = false, updatable = false)
    private String entityTypeCode;

    @Column(name = "entity_type_name", insertable = false, updatable = false)
    private String entityTypeName;

    @Column(name = "description", insertable = false, updatable = false)
    private String description;

    /** RESOLVED / REVIEW */
    @Column(name = "review_status", insertable = false, updatable = false)
    private String reviewStatus;
}
