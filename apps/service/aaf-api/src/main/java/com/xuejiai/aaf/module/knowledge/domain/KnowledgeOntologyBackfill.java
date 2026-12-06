package com.xuejiai.aaf.module.knowledge.domain;

import java.time.LocalDateTime;
import java.util.UUID;

import org.hibernate.annotations.Formula;
import org.hibernate.annotations.Immutable;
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
 * 本体回填（后台只读视图）。
 *
 * <p>CRUD 主键为 {@code row_id}；UUID 列 {@code id} 映射为 {@link #stableId}，即回填任务载荷中的 backfillId。状态由回填服务经
 * JDBC 维护；手动重试经动作端点重新投递任务。
 */
@Getter
@Setter
@Entity
@Immutable
@Table(name = "ai_knowledge_ontology_backfill")
@AttributeOverride(name = "id", column = @Column(name = "row_id"))
@AttributeOverride(
        name = "createTime",
        column = @Column(name = "created_at", insertable = false, updatable = false))
@AttributeOverride(name = "updateTime", column = @Column(name = "updated_at"))
@SQLDelete(
        sql =
                "UPDATE ai_knowledge_ontology_backfill SET deleted = true, delete_time ="
                        + " CURRENT_TIMESTAMP WHERE row_id = ?")
public class KnowledgeOntologyBackfill extends BaseEntity {

    @Column(name = "id", nullable = false, insertable = false, updatable = false)
    private UUID stableId;

    @CrudReference(
            targetResource = "knowledge.knowledge-base",
            capabilities = ReferenceCapability.READ)
    @Column(name = "knowledge_base_id", nullable = false, insertable = false, updatable = false)
    private Long knowledgeBaseId;

    @Column(name = "target_version_id", insertable = false, updatable = false)
    private UUID targetVersionId;

    @Formula(
            "(select v.version_no from ai_knowledge_ontology_version v where v.id = target_version_id)")
    private Integer targetVersionNo;

    /** version:{no} 或 run:{runId}（代际追平） */
    @Column(name = "trigger_key", insertable = false, updatable = false)
    private String triggerKey;

    /** PENDING / RUNNING / SUCCEEDED / FAILED */
    @Column(name = "status", insertable = false, updatable = false)
    private String status;

    @Column(name = "attempt", insertable = false, updatable = false)
    private Integer attempt;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "affected", insertable = false, updatable = false, columnDefinition = "jsonb")
    private String affected;

    @Column(name = "error_message", insertable = false, updatable = false)
    private String errorMessage;

    @Column(name = "started_at", insertable = false, updatable = false)
    private LocalDateTime startedAt;

    @Column(name = "finished_at", insertable = false, updatable = false)
    private LocalDateTime finishedAt;
}
