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
 * 本体候选（后台只读视图）。
 *
 * <p>CRUD 主键为 {@code row_id}；UUID 列 {@code id} 映射为 {@link #stableId}。计数按当前生效 run 的支持行实时聚合，与演进口径一致。驳回经动作端点执行。
 */
@Getter
@Setter
@Entity
@Immutable
@Table(name = "ai_knowledge_ontology_candidate")
@AttributeOverride(name = "id", column = @Column(name = "row_id"))
@AttributeOverride(
        name = "createTime",
        column = @Column(name = "created_at", insertable = false, updatable = false))
@AttributeOverride(name = "updateTime", column = @Column(name = "updated_at"))
@SQLDelete(
        sql =
                "UPDATE ai_knowledge_ontology_candidate SET deleted = true, delete_time ="
                        + " CURRENT_TIMESTAMP WHERE row_id = ?")
public class KnowledgeOntologyCandidate extends BaseEntity {

    @Column(name = "id", nullable = false, insertable = false, updatable = false)
    private UUID stableId;

    @CrudReference(
            targetResource = "knowledge.knowledge-base",
            capabilities = ReferenceCapability.READ)
    @Column(name = "knowledge_base_id", nullable = false, insertable = false, updatable = false)
    private Long knowledgeBaseId;

    /** ENTITY_TYPE / RELATION_TYPE */
    @Column(name = "kind", insertable = false, updatable = false)
    private String kind;

    @Column(name = "normalized_name", insertable = false, updatable = false)
    private String normalizedName;

    @Column(name = "display_name", insertable = false, updatable = false)
    private String displayName;

    @Column(name = "code_suggestion", insertable = false, updatable = false)
    private String codeSuggestion;

    @Column(name = "definition", insertable = false, updatable = false)
    private String definition;

    /** 实体类型候选建议的父类型编码。 */
    @Formula("(select p.code from ai_knowledge_entity_type p where p.id = parent_type_id)")
    private String parentTypeCode;

    /** OBSERVING / MAPPED / PROMOTED / EXPIRED / REJECTED */
    @Column(name = "status", insertable = false, updatable = false)
    private String status;

    /** MAPPED 的映射目标或 PROMOTED 的生效项编码。 */
    @Formula(
            "(select coalesce("
                    + "(select t.code from ai_knowledge_entity_type t"
                    + " where t.id = coalesce(mapped_target_id, promoted_item_id)),"
                    + "(select r.code from ai_knowledge_relation_type r"
                    + " where r.id = coalesce(mapped_target_id, promoted_item_id))))")
    private String targetCode;

    /** 疑似重复的已有项编码，生效时据此生成合并提案。 */
    @Formula(
            "(select coalesce("
                    + "(select t.code from ai_knowledge_entity_type t where t.id = suspect_target_id),"
                    + "(select r.code from ai_knowledge_relation_type r where r.id = suspect_target_id)))")
    private String suspectTargetCode;

    /** CAPACITY 等：阻止自动生效但不改变状态。 */
    @Column(name = "blocked_reason", insertable = false, updatable = false)
    private String blockedReason;

    /** 当前生效 run 中的出现次数。 */
    @Formula(
            "(select count(*) from ai_knowledge_ontology_candidate_support s"
                    + " join ai_knowledge_document d on d.id = s.document_id"
                    + " and d.active_run_id = s.run_id and d.deleted = false"
                    + " where s.candidate_id = id)")
    private Long occurrenceCount;

    /** 当前生效 run 中出现的文档数。 */
    @Formula(
            "(select count(distinct s.document_id) from ai_knowledge_ontology_candidate_support s"
                    + " join ai_knowledge_document d on d.id = s.document_id"
                    + " and d.active_run_id = s.run_id and d.deleted = false"
                    + " where s.candidate_id = id)")
    private Long documentCount;

    @Column(name = "reviewed_by", insertable = false, updatable = false)
    private Long reviewedBy;

    @Column(name = "review_comment", insertable = false, updatable = false)
    private String reviewComment;
}
