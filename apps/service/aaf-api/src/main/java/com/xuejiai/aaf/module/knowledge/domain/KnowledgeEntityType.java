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
 * 知识库实体类型（后台只读视图）。
 *
 * <p>CRUD 主键为 {@code row_id}；UUID 列 {@code id} 是业务键与实例外键目标，映射为 {@link #stableId}。项表由本体服务经 JDBC
 * 维护，变更走提案，JPA 只读。
 */
@Getter
@Setter
@Entity
@Immutable
@Table(name = "ai_knowledge_entity_type")
@AttributeOverride(name = "id", column = @Column(name = "row_id"))
@AttributeOverride(
        name = "createTime",
        column = @Column(name = "created_at", insertable = false, updatable = false))
@AttributeOverride(name = "updateTime", column = @Column(name = "updated_at"))
@SQLDelete(
        sql =
                "UPDATE ai_knowledge_entity_type SET deleted = true, delete_time = CURRENT_TIMESTAMP"
                        + " WHERE row_id = ?")
public class KnowledgeEntityType extends BaseEntity {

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

    /** 父类型编码；根类型为空。 */
    @Formula("(select p.code from ai_knowledge_entity_type p where p.id = parent_id)")
    private String parentCode;

    @Column(name = "depth", insertable = false, updatable = false)
    private Short depth;

    /** DEFAULT / AUTO / PROPOSAL / ADMIN / SYSTEM */
    @Column(name = "source", insertable = false, updatable = false)
    private String source;

    /** ACTIVE / MERGED / DELETED */
    @Column(name = "status", insertable = false, updatable = false)
    private String status;

    /** 合并或删除后的重定向目标编码。 */
    @Formula("(select r.code from ai_knowledge_entity_type r where r.id = redirect_to_id)")
    private String redirectToCode;

    /** OTHER 为 true：不可删除、不可作为父类型。 */
    @Column(name = "protected", insertable = false, updatable = false)
    private Boolean protectedItem;

    @Column(name = "introduced_version_no", insertable = false, updatable = false)
    private Integer introducedVersionNo;

    @Column(name = "changed_version_no", insertable = false, updatable = false)
    private Integer changedVersionNo;
}
