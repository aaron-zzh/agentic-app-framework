package com.xuejiai.aaf.module.knowledge.domain;

import java.time.LocalDateTime;
import java.util.UUID;

import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.Formula;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.SQLDelete;
import org.hibernate.type.SqlTypes;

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
 * 本体结构性变更提案（后台视图）。
 *
 * <p>CRUD 主键为 {@code row_id}；UUID 列 {@code id} 映射为 {@link #stableId}。创建、通过与驳回由 {@code
 * OntologyProposalService} 经 JDBC 执行；JPA 只允许在 PENDING 时更新审核意见，其余业务列只读。创建者沿用表内的 {@code
 * created_by / created_by_type}（Polymorphic Actor）。
 */
@Getter
@Setter
@Entity
@DynamicUpdate
@Table(name = "ai_knowledge_ontology_proposal")
@AttributeOverride(name = "id", column = @Column(name = "row_id"))
@AttributeOverride(
        name = "createTime",
        column = @Column(name = "created_at", insertable = false, updatable = false))
@AttributeOverride(name = "updateTime", column = @Column(name = "updated_at"))
@AttributeOverride(
        name = "createBy",
        column = @Column(name = "created_by", insertable = false, updatable = false))
@AttributeOverride(
        name = "createByType",
        column = @Column(name = "created_by_type", insertable = false, updatable = false))
@SQLDelete(
        sql =
                "UPDATE ai_knowledge_ontology_proposal SET deleted = true, delete_time ="
                        + " CURRENT_TIMESTAMP WHERE row_id = ?")
public class KnowledgeOntologyProposal extends BaseEntity {

    @Column(name = "id", nullable = false, insertable = false, updatable = false)
    private UUID stableId;

    @CrudReference(
            targetResource = "knowledge.knowledge-base",
            capabilities = ReferenceCapability.READ)
    @Column(name = "knowledge_base_id", nullable = false, insertable = false, updatable = false)
    private Long knowledgeBaseId;

    /** MERGE / RENAME / DELETE / REPARENT / CHANGE_CONSTRAINT */
    @Column(name = "change_type", insertable = false, updatable = false)
    private String changeType;

    /** ENTITY_TYPE / RELATION_TYPE */
    @Column(name = "target_kind", insertable = false, updatable = false)
    private String targetKind;

    @Column(name = "source_item_id", insertable = false, updatable = false)
    private UUID sourceItemId;

    @Column(name = "target_item_id", insertable = false, updatable = false)
    private UUID targetItemId;

    /** 涉及项编码（编码永不改变）。 */
    @Formula(
            "(select coalesce("
                    + "(select t.code from ai_knowledge_entity_type t where t.id = source_item_id),"
                    + "(select r.code from ai_knowledge_relation_type r where r.id = source_item_id)))")
    private String sourceCode;

    /** MERGE 目标或 REPARENT 新父类型编码。 */
    @Formula(
            "(select coalesce("
                    + "(select t.code from ai_knowledge_entity_type t where t.id = target_item_id),"
                    + "(select r.code from ai_knowledge_relation_type r where r.id = target_item_id)))")
    private String targetCode;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "payload", insertable = false, updatable = false, columnDefinition = "jsonb")
    private String payload;

    @Column(name = "reason", insertable = false, updatable = false)
    private String reason;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "impact", insertable = false, updatable = false, columnDefinition = "jsonb")
    private String impact;

    @Column(name = "base_version_no", insertable = false, updatable = false)
    private Integer baseVersionNo;

    /** SYSTEM / ADMIN */
    @Column(name = "origin", insertable = false, updatable = false)
    private String origin;

    /** PENDING / APPROVED / APPLIED / REJECTED / EXPIRED */
    @Column(name = "status", insertable = false, updatable = false)
    private String status;

    @Column(name = "result_version_id", insertable = false, updatable = false)
    private UUID resultVersionId;

    /** 审核意见：PENDING 时可经标准更新保存，驳回时作为意见传给提案服务。 */
    @Column(name = "review_comment", length = 1000)
    private String reviewComment;

    @Column(name = "reviewed_by", insertable = false, updatable = false)
    private Long reviewedBy;

    @Column(name = "reviewed_at", insertable = false, updatable = false)
    private LocalDateTime reviewedAt;
}
