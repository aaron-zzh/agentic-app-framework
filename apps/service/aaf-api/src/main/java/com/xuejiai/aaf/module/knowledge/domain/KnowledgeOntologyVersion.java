package com.xuejiai.aaf.module.knowledge.domain;

import java.time.LocalDateTime;
import java.util.UUID;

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
 * 知识库本体版本（后台只读视图）。
 *
 * <p>CRUD 主键为 {@code row_id}；UUID 列 {@code id} 是业务键，映射为 {@link #stableId}。版本由本体服务经 JDBC 写入，JPA 只读。
 */
@Getter
@Setter
@Entity
@Immutable
@Table(name = "ai_knowledge_ontology_version")
@AttributeOverride(name = "id", column = @Column(name = "row_id"))
@AttributeOverride(
        name = "createTime",
        column = @Column(name = "created_at", insertable = false, updatable = false))
@AttributeOverride(name = "updateTime", column = @Column(name = "updated_at"))
@SQLDelete(
        sql =
                "UPDATE ai_knowledge_ontology_version SET deleted = true, delete_time = CURRENT_TIMESTAMP"
                        + " WHERE row_id = ?")
public class KnowledgeOntologyVersion extends BaseEntity {

    @Column(name = "id", nullable = false, insertable = false, updatable = false)
    private UUID stableId;

    @CrudReference(
            targetResource = "knowledge.knowledge-base",
            capabilities = ReferenceCapability.READ)
    @Column(name = "knowledge_base_id", nullable = false, insertable = false, updatable = false)
    private Long knowledgeBaseId;

    @Column(name = "version_no", insertable = false, updatable = false)
    private Integer versionNo;

    /** ACTIVE / SUPERSEDED */
    @Column(name = "status", insertable = false, updatable = false)
    private String status;

    /** INIT / CANDIDATE_PROMOTED / PROPOSAL_APPROVED / SYSTEM_REGISTERED */
    @Column(name = "trigger_type", insertable = false, updatable = false)
    private String triggerType;

    @Column(name = "trigger_ref_id", insertable = false, updatable = false)
    private UUID triggerRefId;

    @Column(name = "snapshot_digest", insertable = false, updatable = false)
    private String snapshotDigest;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "snapshot", insertable = false, updatable = false, columnDefinition = "jsonb")
    private String snapshot;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(
            name = "change_summary",
            insertable = false,
            updatable = false,
            columnDefinition = "jsonb")
    private String changeSummary;

    @Column(name = "superseded_at", insertable = false, updatable = false)
    private LocalDateTime supersededAt;
}
