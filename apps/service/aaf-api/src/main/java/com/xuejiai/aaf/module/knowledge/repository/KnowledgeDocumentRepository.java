package com.xuejiai.aaf.module.knowledge.repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.framework.crud.CrudEntityRepository;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeDocument;

/** 知识库文档仓储。 */
public interface KnowledgeDocumentRepository extends CrudEntityRepository<KnowledgeDocument> {

    Page<KnowledgeDocument> findByKnowledgeBaseId(Long knowledgeBaseId, Pageable pageable);

    Page<KnowledgeDocument> findByKnowledgeBaseIdAndFileTypeIn(
            Long knowledgeBaseId, Collection<String> fileTypes, Pageable pageable);

    /** 排除指定文件类型的文档分页；文件类型为空的文档视为未排除。 */
    @Query(
            "SELECT d FROM KnowledgeDocument d WHERE d.knowledgeBaseId = :knowledgeBaseId AND d.deleted = false AND (d.fileType IS NULL OR d.fileType NOT IN :fileTypes)")
    Page<KnowledgeDocument> findByKnowledgeBaseIdExcludingFileTypes(
            @Param("knowledgeBaseId") Long knowledgeBaseId,
            @Param("fileTypes") Collection<String> fileTypes,
            Pageable pageable);

    Optional<KnowledgeDocument> findByIdAndKnowledgeBaseId(Long id, Long knowledgeBaseId);

    Optional<KnowledgeDocument> findByKnowledgeBaseIdAndSourceKeyAndDeletedFalse(
            Long knowledgeBaseId, String sourceKey);

    List<KnowledgeDocument> findByKnowledgeBaseIdAndSourceKeyStartingWithAndDeletedFalse(
            Long knowledgeBaseId, String sourceKeyPrefix);

    /** 跨知识库按来源类型与来源键前缀查询；调用方按需在忽略组织过滤下调用（配合 v20 来源键前缀索引）。 */
    List<KnowledgeDocument> findBySourceTypeAndSourceKeyStartingWithAndDeletedFalse(
            String sourceType, String sourceKeyPrefix);

    @Query(
            "SELECT COALESCE(SUM(d.fileSize), 0) FROM KnowledgeDocument d WHERE d.knowledgeBaseId = :knowledgeBaseId AND d.deleted = false")
    long sumFileSizeByKnowledgeBaseId(Long knowledgeBaseId);

    @Query(
            "SELECT COUNT(d) FROM KnowledgeDocument d WHERE d.knowledgeBaseId = :knowledgeBaseId AND d.deleted = false")
    long countByKnowledgeBaseId(Long knowledgeBaseId);

    @Query(
            "SELECT COUNT(d) FROM KnowledgeDocument d WHERE d.knowledgeBaseId = :knowledgeBaseId AND d.status = :status AND d.deleted = false")
    long countByKnowledgeBaseIdAndStatus(Long knowledgeBaseId, Integer status);

    @Query(
            "SELECT COALESCE(SUM(d.chunkCount), 0) FROM KnowledgeDocument d WHERE d.knowledgeBaseId = :knowledgeBaseId AND d.deleted = false")
    long sumChunkCountByKnowledgeBaseId(Long knowledgeBaseId);

    @Query(
            """
            SELECT d FROM KnowledgeDocument d
            WHERE d.id > :afterId
              AND d.id <= :cycleMaxId
              AND d.deleted = false
            ORDER BY d.id ASC
            """)
    List<KnowledgeDocument> findRecoveryScanWindow(
            @Param("afterId") Long afterId,
            @Param("cycleMaxId") Long cycleMaxId,
            Pageable pageable);

    @Query("SELECT COALESCE(MAX(d.id), 0) FROM KnowledgeDocument d WHERE d.deleted = false")
    long findRecoveryCycleMaxId();

    @Modifying(clearAutomatically = true)
    @Transactional
    @Query(
            """
            UPDATE KnowledgeDocument d
            SET d.updateTime = CURRENT_TIMESTAMP
            WHERE d.id = :documentId
              AND d.status = :status
              AND d.updateTime = :observedUpdateTime
              AND d.deleted = false
            """)
    int touchDispatchTimeIfPending(
            @Param("documentId") Long documentId,
            @Param("status") Integer status,
            @Param("observedUpdateTime") LocalDateTime observedUpdateTime);
}
