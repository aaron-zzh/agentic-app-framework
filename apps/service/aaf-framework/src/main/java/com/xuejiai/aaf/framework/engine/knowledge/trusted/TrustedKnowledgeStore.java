package com.xuejiai.aaf.framework.engine.knowledge.trusted;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.chunker.DocumentChunk;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractionContract;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelAssetProfile;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyEvolutionService;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologySnapshot;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeSearchContracts.SourceFilters;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeSearchContracts.SourceRef;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeSearchContracts.Visibility;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeUsagePort.BillingContext;

import lombok.RequiredArgsConstructor;

/** NexusKB PostgreSQL 真理存储。所有投影只从本组件读取规范事实。 */
@Component
@RequiredArgsConstructor
public class TrustedKnowledgeStore {

    /** 实体键与事实键的公式版本，与 {@code KnowledgePipelineService.NORMALIZATION_VERSION} 同步。 */
    private static final String NORMALIZATION_VERSION = "v2";

    private final JdbcTemplate jdbcTemplate;
    private final OntologyStore ontologyStore;
    private final OntologyEvolutionService ontologyEvolutionService;

    /**
     * 开始或复用入库代际。
     *
     * <p>新建 run 直接冻结调用方传入的快照（即计算 fingerprint 时读到的那一份），不再读取当前版本；复用 run 时按 run 记录的 {@code
     * ontology_version_id} 加载快照，并断言与传入快照版本一致（fingerprint 含快照摘要，命中即同版本）。
     *
     * @param snapshot 管道计算 fingerprint 时读取的本体快照
     * @param contract 由 {@code snapshot} 构建的抽取契约
     */
    @Transactional
    public RunContext beginRun(
            Long knowledgeBaseId,
            Long documentId,
            Long sourceDocumentVersionId,
            String contentHash,
            String fingerprint,
            String parserVersion,
            String chunkDigest,
            KnowledgeIngestConfigurationService.Snapshot configuration,
            OntologySnapshot snapshot,
            ExtractionContract contract,
            String embeddingModelId) {
        if (!knowledgeBaseId.equals(snapshot.knowledgeBaseId())) {
            throw new IllegalArgumentException(
                    "本体快照不属于该知识库: " + snapshot.knowledgeBaseId() + " ≠ " + knowledgeBaseId);
        }
        if (contract.ontology() != snapshot) {
            throw new IllegalArgumentException("抽取契约必须由传入的本体快照构建");
        }
        var source =
                jdbcTemplate.queryForObject(
                        """
                        SELECT b.owner_id, d.uploaded_by, COALESCE(CAST(d.org_id AS text), 'system'),
                               d.active_run_id, d.ingest_fence
                        FROM ai_knowledge_document d
                        JOIN ai_knowledge_base b ON b.id = d.knowledge_base_id AND b.deleted = false
                        WHERE d.id = ? AND d.knowledge_base_id = ? AND d.deleted = false
                        FOR UPDATE OF d
                        """,
                        (rs, rowNum) ->
                                new RunSource(
                                        rs.getObject(1, Long.class),
                                        rs.getObject(2, Long.class),
                                        rs.getString(3),
                                        rs.getObject(4, UUID.class),
                                        rs.getLong(5)),
                        documentId,
                        knowledgeBaseId);
        if (source == null) {
            throw new IllegalStateException("知识来源不存在: " + documentId);
        }

        var existing = findRun(documentId, fingerprint);
        if (existing.isPresent()) {
            var run = existing.get();
            var frozen = ontologyStore.snapshot(run.ontologyVersionId());
            if (!frozen.versionId().equals(snapshot.versionId())) {
                throw new IllegalStateException(
                        "复用 run 冻结的本体版本与本次快照不一致: run="
                                + run.runId()
                                + ", frozen="
                                + frozen.versionId()
                                + ", current="
                                + snapshot.versionId());
            }
            var frozenContract = ExtractionContract.forOntology(frozen);
            if ("FAILED".equals(run.status())) {
                var fencingToken = source.ingestFence() + 1;
                jdbcTemplate.update(
                        "UPDATE ai_knowledge_document SET ingest_fence = ? WHERE id = ?",
                        fencingToken,
                        documentId);
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_ingest_run
                        SET status = 'PROCESSING', error_message = NULL, finished_at = NULL,
                            expected_active_run_id = ?, fencing_token = ?
                        WHERE id = ?
                        """,
                        source.activeRunId(),
                        fencingToken,
                        run.runId());
                return run.context(
                        source.activeRunId(), fencingToken, "PROCESSING", frozenContract);
            }
            return run.context(frozenContract);
        }

        var payer = source.uploadedBy() != null ? source.uploadedBy() : source.ownerId();
        if (payer == null || payer <= 0) {
            throw new IllegalStateException("知识来源缺少上传者且知识库没有拥有者");
        }
        var runId = UUID.randomUUID();
        var runNo =
                Objects.requireNonNullElse(
                        jdbcTemplate.queryForObject(
                                "SELECT COALESCE(MAX(run_no), 0) + 1 FROM ai_knowledge_ingest_run WHERE document_id = ?",
                                Long.class,
                                documentId),
                        1L);
        var fencingToken = source.ingestFence() + 1;
        jdbcTemplate.update(
                "UPDATE ai_knowledge_document SET ingest_fence = ? WHERE id = ?",
                fencingToken,
                documentId);
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_ingest_run
                    (id, knowledge_base_id, document_id, source_document_version_id,
                     run_no, ingest_fingerprint,
                     payer_user_id, status, parser_version, chunk_config_digest,
                     extraction_prompt_snapshot, extraction_prompt_digest, extraction_prompt_version,
                     extraction_user_prompt_snapshot, extraction_user_prompt_digest, extraction_user_prompt_version,
                     extraction_output_contract_version, extraction_model_id,
                     entity_resolution_prompt_snapshot, entity_resolution_prompt_digest, entity_resolution_prompt_version,
                     entity_resolution_user_prompt_snapshot, entity_resolution_user_prompt_digest, entity_resolution_user_prompt_version,
                     entity_resolution_output_contract_version, entity_resolution_model_id,
                     normalization_version, embedding_model_id,
                     ontology_version_id, ontology_snapshot_digest,
                     ontology_normalization_prompt_snapshot, ontology_normalization_prompt_digest,
                     ontology_normalization_prompt_version,
                     ontology_normalization_user_prompt_snapshot,
                     ontology_normalization_user_prompt_digest,
                     ontology_normalization_user_prompt_version,
                     ontology_normalization_output_contract_version,
                     expected_active_run_id, fencing_token)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'PROCESSING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                runId,
                knowledgeBaseId,
                documentId,
                sourceDocumentVersionId,
                runNo,
                fingerprint,
                payer,
                parserVersion,
                chunkDigest,
                configuration.extractionSystem().content(),
                configuration.extractionSystem().sha256(),
                configuration.extractionSystem().version(),
                configuration.extractionUser().content(),
                configuration.extractionUser().sha256(),
                configuration.extractionUser().version(),
                configuration.extractionOutputContractVersion(),
                configuration.extractionModelId(),
                configuration.entityResolutionSystem().content(),
                configuration.entityResolutionSystem().sha256(),
                configuration.entityResolutionSystem().version(),
                configuration.entityResolutionUser().content(),
                configuration.entityResolutionUser().sha256(),
                configuration.entityResolutionUser().version(),
                configuration.entityResolutionOutputContractVersion(),
                configuration.entityResolutionModelId(),
                NORMALIZATION_VERSION,
                embeddingModelId,
                snapshot.versionId(),
                snapshot.digest(),
                configuration.ontologyNormalizationSystem().content(),
                configuration.ontologyNormalizationSystem().sha256(),
                configuration.ontologyNormalizationSystem().version(),
                configuration.ontologyNormalizationUser().content(),
                configuration.ontologyNormalizationUser().sha256(),
                configuration.ontologyNormalizationUser().version(),
                configuration.ontologyNormalizationOutputContractVersion(),
                source.activeRunId(),
                fencingToken);
        jdbcTemplate.update(
                "UPDATE ai_knowledge_document SET content_hash = ?, status = 1, error_message = NULL WHERE id = ?",
                contentHash,
                documentId);
        return new RunContext(
                runId,
                runNo,
                knowledgeBaseId,
                documentId,
                new BillingContext(source.tenantId(), runId, payer),
                source.activeRunId(),
                fencingToken,
                "PROCESSING",
                configuration.extractionSystem().content(),
                configuration.extractionSystem().sha256(),
                configuration.extractionSystem().version(),
                configuration.extractionUser().content(),
                configuration.extractionUser().sha256(),
                configuration.extractionUser().version(),
                configuration.extractionOutputContractVersion(),
                configuration.extractionModelId(),
                configuration.entityResolutionSystem().content(),
                configuration.entityResolutionSystem().sha256(),
                configuration.entityResolutionSystem().version(),
                configuration.entityResolutionUser().content(),
                configuration.entityResolutionUser().sha256(),
                configuration.entityResolutionUser().version(),
                configuration.entityResolutionOutputContractVersion(),
                configuration.entityResolutionModelId(),
                configuration.ontologyNormalizationSystem().content(),
                configuration.ontologyNormalizationSystem().sha256(),
                configuration.ontologyNormalizationSystem().version(),
                configuration.ontologyNormalizationUser().content(),
                configuration.ontologyNormalizationUser().sha256(),
                configuration.ontologyNormalizationUser().version(),
                configuration.ontologyNormalizationOutputContractVersion(),
                snapshot,
                contract);
    }

    private Optional<StoredRun> findRun(Long documentId, String fingerprint) {
        return jdbcTemplate
                .query(
                        """
                        SELECT r.id, r.run_no, r.knowledge_base_id, r.document_id, r.payer_user_id,
                               COALESCE(CAST(d.org_id AS text), 'system'), r.expected_active_run_id,
                               r.fencing_token, r.status, r.extraction_prompt_snapshot,
                               r.extraction_prompt_digest, r.extraction_prompt_version,
                               r.extraction_user_prompt_snapshot, r.extraction_user_prompt_digest,
                               r.extraction_user_prompt_version, r.extraction_output_contract_version,
                               r.extraction_model_id, r.entity_resolution_prompt_snapshot,
                               r.entity_resolution_prompt_digest, r.entity_resolution_prompt_version,
                               r.entity_resolution_user_prompt_snapshot,
                               r.entity_resolution_user_prompt_digest,
                               r.entity_resolution_user_prompt_version,
                               r.entity_resolution_output_contract_version,
                               r.entity_resolution_model_id, r.ontology_version_id,
                               r.ontology_normalization_prompt_snapshot,
                               r.ontology_normalization_prompt_digest,
                               r.ontology_normalization_prompt_version,
                               r.ontology_normalization_user_prompt_snapshot,
                               r.ontology_normalization_user_prompt_digest,
                               r.ontology_normalization_user_prompt_version,
                               r.ontology_normalization_output_contract_version
                        FROM ai_knowledge_ingest_run r
                        JOIN ai_knowledge_document d ON d.id = r.document_id
                        WHERE r.document_id = ? AND r.ingest_fingerprint = ?
                          AND r.status <> 'SUPERSEDED'
                        """,
                        (rs, rowNum) ->
                                new StoredRun(
                                        rs.getObject(1, UUID.class),
                                        rs.getLong(2),
                                        rs.getLong(3),
                                        rs.getLong(4),
                                        rs.getLong(5),
                                        rs.getString(6),
                                        rs.getObject(7, UUID.class),
                                        rs.getLong(8),
                                        rs.getString(9),
                                        rs.getString(10),
                                        rs.getString(11),
                                        rs.getInt(12),
                                        rs.getString(13),
                                        rs.getString(14),
                                        rs.getInt(15),
                                        rs.getString(16),
                                        rs.getString(17),
                                        rs.getString(18),
                                        rs.getString(19),
                                        rs.getInt(20),
                                        rs.getString(21),
                                        rs.getString(22),
                                        rs.getInt(23),
                                        rs.getString(24),
                                        rs.getString(25),
                                        rs.getObject(26, UUID.class),
                                        rs.getString(27),
                                        rs.getString(28),
                                        rs.getInt(29),
                                        rs.getString(30),
                                        rs.getString(31),
                                        rs.getInt(32),
                                        rs.getString(33)),
                        documentId,
                        fingerprint)
                .stream()
                .findFirst();
    }

    @Transactional
    public List<StoredChunk> storeChunks(RunContext run, List<DocumentChunk> chunks) {
        var stored = new ArrayList<StoredChunk>(chunks.size());
        for (var chunk : chunks) {
            var contentHash = sha256(chunk.content());
            var metadata = chunk.metadata() == null ? Map.<String, Object>of() : chunk.metadata();
            var sectionPath = Objects.toString(metadata.get("section_path"), null);
            var pageNo = number(metadata.get("page"));
            var startOffset = number(metadata.get("start_offset"));
            var endOffset = number(metadata.get("end_offset"));
            var stableId =
                    jdbcTemplate.queryForObject(
                            """
                            INSERT INTO ai_knowledge_chunk
                                (run_id, document_id, knowledge_base_id, content, content_hash,
                                 chunk_index, token_count, section_path, page_no, start_offset,
                                 end_offset, metadata)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb))
                            ON CONFLICT (run_id, chunk_index) DO UPDATE SET
                                content = EXCLUDED.content,
                                content_hash = EXCLUDED.content_hash,
                                token_count = EXCLUDED.token_count,
                                section_path = EXCLUDED.section_path,
                                page_no = EXCLUDED.page_no,
                                start_offset = EXCLUDED.start_offset,
                                end_offset = EXCLUDED.end_offset,
                                metadata = EXCLUDED.metadata
                            RETURNING stable_id
                            """,
                            UUID.class,
                            run.runId(),
                            run.documentId(),
                            run.knowledgeBaseId(),
                            chunk.content(),
                            contentHash,
                            chunk.index(),
                            chunk.tokenCount(),
                            sectionPath,
                            pageNo,
                            startOffset,
                            endOffset,
                            JsonUtils.toJsonString(metadata));
            stored.add(
                    new StoredChunk(
                            Objects.requireNonNull(stableId),
                            chunk.index(),
                            chunk.content(),
                            contentHash,
                            chunk.tokenCount(),
                            metadata));
        }
        return List.copyOf(stored);
    }

    /** 按规范化别名与实体类型 ID 精确匹配实体，同名不同类型的实体不会命中；按实体创建时间升序，确定性消歧多命中时取首个。 */
    public List<EntityCandidate> findExactEntities(
            Long knowledgeBaseId, String normalizedAlias, UUID entityTypeId) {
        return jdbcTemplate.query(
                """
                SELECT e.id, e.canonical_name, e.entity_type_id, t.code, e.description
                FROM ai_knowledge_entity_alias a
                JOIN ai_knowledge_entity e ON e.id = a.entity_id AND e.merged_into_id IS NULL
                JOIN ai_knowledge_entity_type t ON t.id = e.entity_type_id
                WHERE a.knowledge_base_id = ? AND a.normalized_alias = ?
                  AND e.entity_type_id = ?
                ORDER BY e.created_at, e.id
                """,
                (rs, rowNum) ->
                        new EntityCandidate(
                                rs.getObject(1, UUID.class),
                                rs.getString(2),
                                rs.getObject(3, UUID.class),
                                rs.getString(4),
                                rs.getString(5)),
                knowledgeBaseId,
                normalizedAlias,
                entityTypeId);
    }

    /**
     * 按向量距离与名称包含关系召回同类型消歧候选。
     *
     * <p>只召回实体类型 ID 一致的实体；名称包含命中的候选始终保留；仅靠向量召回的候选需余弦距离不超过 {@code maxDistance}，避免明显无关实体进入大模型消歧。
     */
    public List<ScoredEntityCandidate> findEntityCandidates(
            Long knowledgeBaseId,
            String normalizedAlias,
            UUID entityTypeId,
            float[] mentionEmbedding,
            double maxDistance,
            int limit) {
        return jdbcTemplate.query(
                """
                WITH scored AS (
                    SELECT e.id, e.canonical_name, e.entity_type_id, e.description,
                           MIN(CASE WHEN vector.entity_id IS NULL THEN 2.0
                                    ELSE vector.embedding <=> CAST(? AS vector) END) AS distance,
                           bool_or(lower(e.canonical_name) LIKE ?
                                   OR COALESCE(a.normalized_alias LIKE ?, false)) AS lexical
                    FROM ai_knowledge_entity e
                    LEFT JOIN ai_knowledge_entity_alias a ON a.entity_id = e.id
                    LEFT JOIN ai_knowledge_entity_embedding vector ON vector.entity_id = e.id
                    WHERE e.knowledge_base_id = ? AND e.merged_into_id IS NULL
                      AND e.entity_type_id = ?
                    GROUP BY e.id, e.canonical_name, e.entity_type_id, e.description
                )
                SELECT s.id, s.canonical_name, s.entity_type_id, t.code, s.description, s.distance
                FROM scored s
                JOIN ai_knowledge_entity_type t ON t.id = s.entity_type_id
                WHERE s.lexical OR s.distance <= ?
                ORDER BY s.distance, s.canonical_name, s.id
                LIMIT ?
                """,
                (rs, rowNum) ->
                        new ScoredEntityCandidate(
                                new EntityCandidate(
                                        rs.getObject(1, UUID.class),
                                        rs.getString(2),
                                        rs.getObject(3, UUID.class),
                                        rs.getString(4),
                                        rs.getString(5)),
                                rs.getDouble(6)),
                vector(mentionEmbedding),
                "%" + normalizedAlias + "%",
                "%" + normalizedAlias + "%",
                knowledgeBaseId,
                entityTypeId,
                maxDistance,
                limit);
    }

    /**
     * 新建实体或命中同类型同别名的已有实体。
     *
     * <p>{@code entity_key = sha256("v2|" + entityTypeId + "|" + normalizedAlias)}。{@code typeCandidateId}
     * 为以回退类型写入时关联的实体类型候选，已有实体未关联候选时补写。
     */
    @Transactional
    public UUID createOrAliasEntity(
            Long knowledgeBaseId,
            UUID runId,
            String name,
            UUID entityTypeId,
            UUID typeCandidateId,
            String description,
            String normalizedAlias,
            boolean review) {
        Objects.requireNonNull(entityTypeId, "entityTypeId 不能为空");
        var key = entityKey(entityTypeId, normalizedAlias);
        var entityId =
                jdbcTemplate.queryForObject(
                        """
                        INSERT INTO ai_knowledge_entity
                            (knowledge_base_id, canonical_name, entity_type_id, type_candidate_id,
                             entity_key, description, review_status)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (knowledge_base_id, entity_key) DO UPDATE SET
                            description = COALESCE(ai_knowledge_entity.description, EXCLUDED.description),
                            type_candidate_id = COALESCE(
                                ai_knowledge_entity.type_candidate_id, EXCLUDED.type_candidate_id),
                            updated_at = CURRENT_TIMESTAMP
                        RETURNING id
                        """,
                        UUID.class,
                        knowledgeBaseId,
                        name,
                        entityTypeId,
                        typeCandidateId,
                        key,
                        description,
                        review ? "REVIEW" : "RESOLVED");
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_entity_alias
                    (knowledge_base_id, entity_id, normalized_alias, confidence, source_run_id)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (knowledge_base_id, normalized_alias, entity_id) DO NOTHING
                """,
                knowledgeBaseId,
                entityId,
                normalizedAlias,
                review ? 0.5 : 1.0,
                runId);
        return Objects.requireNonNull(entityId);
    }

    /**
     * 写入实体客体事实与断言。
     *
     * <p>已归类：{@code fact_key = sha256("v2|" + subjectId + "|R:" + relationTypeId + "|ENTITY|" + objectId)}；未归类以
     * {@code "U:" + normalize(predicate)} 代替关系段。对称关系的主客体顺序由调用方在写入前规范化。
     */
    @Transactional
    public PersistedFact persistFact(
            RunContext run,
            UUID subjectId,
            FactRelation relation,
            UUID objectId,
            double confidence,
            UUID focusChunkId,
            String quote,
            int startOffset,
            int endOffset,
            List<UUID> contextChunkIds,
            FactAssertion assertion) {
        var factKey = factKey(subjectId, relation, "ENTITY", objectId.toString());
        var factId =
                jdbcTemplate.queryForObject(
                        """
                        INSERT INTO ai_knowledge_fact
                            (knowledge_base_id, subject_entity_id, predicate_text, relation_type_id,
                             relation_candidate_id, classification, object_kind,
                             object_entity_id, fact_key, confidence)
                        VALUES (?, ?, ?, ?, ?, ?, 'ENTITY', ?, ?, ?)
                        ON CONFLICT (knowledge_base_id, fact_key) DO UPDATE SET
                            confidence = GREATEST(ai_knowledge_fact.confidence, EXCLUDED.confidence),
                            relation_candidate_id = COALESCE(
                                ai_knowledge_fact.relation_candidate_id, EXCLUDED.relation_candidate_id),
                            updated_at = CURRENT_TIMESTAMP
                        RETURNING id
                        """,
                        UUID.class,
                        run.knowledgeBaseId(),
                        subjectId,
                        relation.predicateText(),
                        relation.relationTypeId(),
                        relation.relationCandidateId(),
                        relation.classification(),
                        objectId,
                        factKey,
                        confidence);
        return persistEvidence(
                run,
                Objects.requireNonNull(factId),
                factKey,
                relation,
                confidence,
                focusChunkId,
                quote,
                startOffset,
                endOffset,
                contextChunkIds,
                assertion);
    }

    /** 写入字面值客体事实与断言；键公式同 {@link #persistFact}，客体段为 {@code normalize(literal)}。 */
    @Transactional
    public PersistedFact persistLiteralFact(
            RunContext run,
            UUID subjectId,
            FactRelation relation,
            String literal,
            double confidence,
            UUID focusChunkId,
            String quote,
            int startOffset,
            int endOffset,
            List<UUID> contextChunkIds,
            FactAssertion assertion) {
        var factKey = factKey(subjectId, relation, "LITERAL", normalize(literal));
        var factId =
                jdbcTemplate.queryForObject(
                        """
                        INSERT INTO ai_knowledge_fact
                            (knowledge_base_id, subject_entity_id, predicate_text, relation_type_id,
                             relation_candidate_id, classification, object_kind,
                             object_literal, fact_key, confidence)
                        VALUES (?, ?, ?, ?, ?, ?, 'LITERAL', ?, ?, ?)
                        ON CONFLICT (knowledge_base_id, fact_key) DO UPDATE SET
                            confidence = GREATEST(ai_knowledge_fact.confidence, EXCLUDED.confidence),
                            relation_candidate_id = COALESCE(
                                ai_knowledge_fact.relation_candidate_id, EXCLUDED.relation_candidate_id),
                            updated_at = CURRENT_TIMESTAMP
                        RETURNING id
                        """,
                        UUID.class,
                        run.knowledgeBaseId(),
                        subjectId,
                        relation.predicateText(),
                        relation.relationTypeId(),
                        relation.relationCandidateId(),
                        relation.classification(),
                        literal.trim(),
                        factKey,
                        confidence);
        return persistEvidence(
                run,
                Objects.requireNonNull(factId),
                factKey,
                relation,
                confidence,
                focusChunkId,
                quote,
                startOffset,
                endOffset,
                contextChunkIds,
                assertion);
    }

    private static String factKey(
            UUID subjectId, FactRelation relation, String objectKind, String objectRef) {
        return factKey(
                subjectId, relation.relationTypeId(), relation.predicateText(), objectKind, objectRef);
    }

    /**
     * 事实键公式（写入与回填共用）：已归类为 {@code "R:" + relationTypeId}，未归类为 {@code "U:" + predicateText}；objectRef 为客体实体 ID 或
     * {@code normalize(literal)}。
     */
    private static String factKey(
            UUID subjectId,
            UUID relationTypeId,
            String predicateText,
            String objectKind,
            String objectRef) {
        var relationPart =
                relationTypeId != null ? "R:" + relationTypeId : "U:" + predicateText;
        return sha256(
                NORMALIZATION_VERSION
                        + "|"
                        + subjectId
                        + "|"
                        + relationPart
                        + "|"
                        + objectKind
                        + "|"
                        + objectRef);
    }

    /** 实体键公式（写入与回填共用）：{@code sha256("v2|" + entityTypeId + "|" + normalizedAlias)}。 */
    private static String entityKey(UUID entityTypeId, String normalizedAlias) {
        return sha256(NORMALIZATION_VERSION + "|" + entityTypeId + "|" + normalizedAlias);
    }

    private PersistedFact persistEvidence(
            RunContext run,
            UUID factId,
            String factKey,
            FactRelation relation,
            double confidence,
            UUID focusChunkId,
            String quote,
            int startOffset,
            int endOffset,
            List<UUID> contextChunkIds,
            FactAssertion assertion) {
        Objects.requireNonNull(assertion, "assertion 不能为空");
        var ontology = Objects.requireNonNull(run.ontology(), "入库代际未冻结本体快照");
        var quoteHash = sha256(quote + "|" + startOffset + "|" + endOffset);
        var evidenceId =
                jdbcTemplate.queryForObject(
                        """
                        INSERT INTO ai_knowledge_evidence
                            (run_id, document_id, knowledge_base_id, focus_chunk_id,
                             quote, quote_hash, context_chunk_ids)
                        VALUES (?, ?, ?, ?, ?, ?, CAST(? AS uuid[]))
                        ON CONFLICT (run_id, focus_chunk_id, quote_hash) DO UPDATE SET quote = EXCLUDED.quote
                        RETURNING id
                        """,
                        UUID.class,
                        run.runId(),
                        run.documentId(),
                        run.knowledgeBaseId(),
                        focusChunkId,
                        quote,
                        quoteHash,
                        uuidArray(contextChunkIds));
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_evidence_span (evidence_id, start_offset, end_offset)
                VALUES (?, ?, ?)
                ON CONFLICT (evidence_id, start_offset, end_offset) DO NOTHING
                """,
                evidenceId,
                startOffset,
                endOffset);
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_fact_evidence
                    (fact_id, evidence_id, knowledge_base_id, extract_confidence,
                     valid_at, invalid_at, attributes, ontology_version_id, raw_predicate)
                VALUES (?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?)
                ON CONFLICT (fact_id, evidence_id) DO UPDATE SET
                    extract_confidence = GREATEST(
                        ai_knowledge_fact_evidence.extract_confidence,
                        EXCLUDED.extract_confidence),
                    valid_at = EXCLUDED.valid_at,
                    invalid_at = EXCLUDED.invalid_at,
                    attributes = EXCLUDED.attributes
                """,
                factId,
                evidenceId,
                run.knowledgeBaseId(),
                confidence,
                assertion.validAt(),
                assertion.invalidAt(),
                JsonUtils.toJsonString(assertion.attributes()),
                ontology.versionId(),
                relation.rawPredicate());
        // 候选支持行与断言同一事务写入；计数在演进时按支持行实时聚合
        for (var candidateId : relation.supportCandidateIds()) {
            ontologyStore.insertCandidateSupport(
                    candidateId,
                    evidenceId,
                    run.knowledgeBaseId(),
                    run.runId(),
                    run.documentId());
        }
        return new PersistedFact(
                Objects.requireNonNull(factId), Objects.requireNonNull(evidenceId), factKey);
    }

    @Transactional
    public void markReady(RunContext run) {
        var current = lockDocument(run.documentId());
        requirePublishFence(run, current);
        var updated =
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_ingest_run
                        SET status = 'READY', ready_at = transaction_timestamp()
                        WHERE id = ? AND document_id = ? AND run_no = ?
                          AND fencing_token = ?
                          AND expected_active_run_id IS NOT DISTINCT FROM ?
                          AND status = 'PROCESSING'
                        """,
                        run.runId(),
                        run.documentId(),
                        run.runNo(),
                        run.fencingToken(),
                        run.expectedActiveRunId());
        if (updated != 1 && !"READY".equals(runStatus(run))) {
            throw new IllegalStateException("知识代际 READY generation 校验失败");
        }
    }

    /**
     * 发布代际；代际复用（已 PUBLISHED）路径同样经此方法完成文档状态恢复。
     *
     * @param assetProfile 结构化导入器产出的资产概要，与发布在同一事务内写入 {@code asset_profile}；非结构化文档传 null（列置空）
     */
    @Transactional
    public PublishReceipt publish(RunContext run, ModelAssetProfile assetProfile) {
        var current = lockDocument(run.documentId());
        var status = runStatus(run);
        var assetProfileJson = assetProfile == null ? null : JsonUtils.toJsonString(assetProfile);
        if ("PUBLISHED".equals(status)) {
            if (!run.runId().equals(current.activeRunId())) {
                throw new IllegalStateException("已发布知识代际不是文档当前代际");
            }
            var completed =
                    jdbcTemplate.update(
                            """
                            UPDATE ai_knowledge_document
                            SET status = 2,
                                chunk_count = (SELECT COUNT(*) FROM ai_knowledge_chunk WHERE run_id = ?),
                                asset_profile = CAST(? AS jsonb),
                                error_message = NULL, update_time = transaction_timestamp()
                            WHERE id = ? AND active_run_id = ?
                            """,
                            run.runId(),
                            assetProfileJson,
                            run.documentId(),
                            run.runId());
            if (completed != 1) {
                throw new IllegalStateException("已发布知识代际文档状态恢复失败");
            }
            // 代际复用路径与首次发布共用发布后的本体演进投递与追平回填登记
            ontologyEvolutionService.afterPublish(run.knowledgeBaseId(), run.runId(), run.ontology());
            return publicationReceipt(run);
        }
        requirePublishFence(run, current);
        if (!"READY".equals(status)) {
            throw new IllegalStateException("知识代际发布仅接受 READY 状态，当前状态: " + status);
        }

        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_fact_evidence assertion
                SET recorded_at = transaction_timestamp()
                FROM ai_knowledge_evidence evidence
                WHERE assertion.evidence_id = evidence.id
                  AND evidence.run_id = ?
                  AND assertion.recorded_at IS NULL
                """,
                run.runId());
        var previousRunId = current.activeRunId();
        if (previousRunId != null && !previousRunId.equals(run.runId())) {
            jdbcTemplate.update(
                    """
                    UPDATE ai_knowledge_fact_evidence assertion
                    SET expired_at = transaction_timestamp(),
                        expiration_reason = 'SOURCE_SUPERSEDED'
                    FROM ai_knowledge_evidence evidence
                    WHERE assertion.evidence_id = evidence.id
                      AND evidence.run_id = ?
                      AND assertion.recorded_at IS NOT NULL
                      AND assertion.expired_at IS NULL
                    """,
                    previousRunId);
            jdbcTemplate.update(
                    """
                    UPDATE ai_knowledge_ingest_run
                    SET status = 'SUPERSEDED', finished_at = transaction_timestamp()
                    WHERE id = ? AND status = 'PUBLISHED'
                    """,
                    previousRunId);
            // 旧代际向量随替换一并删除，避免残留在 HNSW 索引中挤占检索 topK
            jdbcTemplate.update(
                    "DELETE FROM ai_knowledge_embedding WHERE run_id = ?", previousRunId);
            // 旧代际事实已失效：映射到该文档的社区置 STALE
            markCommunitiesStale(
                    run.knowledgeBaseId(),
                    "SOURCE_SUPERSEDED",
                    COMMUNITIES_BY_DOCUMENT,
                    run.documentId());
        }
        var switched =
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_document
                        SET active_run_id = ?, status = 2,
                            chunk_count = (SELECT COUNT(*) FROM ai_knowledge_chunk WHERE run_id = ?),
                            asset_profile = CAST(? AS jsonb),
                            error_message = NULL, update_time = transaction_timestamp()
                        WHERE id = ? AND ingest_fence = ?
                          AND active_run_id IS NOT DISTINCT FROM ?
                        """,
                        run.runId(),
                        run.runId(),
                        assetProfileJson,
                        run.documentId(),
                        run.fencingToken(),
                        run.expectedActiveRunId());
        if (switched != 1) {
            throw new IllegalStateException("知识代际发布 CAS 失败");
        }
        var published =
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_ingest_run
                        SET status = 'PUBLISHED', published_at = transaction_timestamp(),
                            finished_at = transaction_timestamp()
                        WHERE id = ? AND status = 'READY'
                        """,
                        run.runId());
        if (published != 1) {
            throw new IllegalStateException("知识代际发布状态切换失败");
        }
        var watermark = incrementProjectionWatermark(run.knowledgeBaseId());
        if (previousRunId != null && !previousRunId.equals(run.runId())) {
            insertRevocationEvent(
                    "document:" + run.documentId() + ":supersede:" + previousRunId,
                    run.knowledgeBaseId(),
                    previousRunId,
                    watermark);
        }
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_graph_outbox
                    (event_key, knowledge_base_id, aggregate_type, aggregate_id, run_id,
                     projection_watermark, event_type)
                SELECT 'fact:' || f.fact_key || ':run:' || CAST(? AS text), f.knowledge_base_id,
                       'FACT', f.id, ?, ?, 'FACT_UPSERT'
                FROM ai_knowledge_fact f
                WHERE EXISTS (
                    SELECT 1 FROM ai_knowledge_fact_evidence assertion
                    JOIN ai_knowledge_evidence evidence
                      ON evidence.id = assertion.evidence_id
                    WHERE assertion.fact_id = f.id
                      AND evidence.run_id = ?
                      AND assertion.recorded_at IS NOT NULL
                      AND assertion.expired_at IS NULL)
                ON CONFLICT (event_key) DO NOTHING
                """,
                run.runId(),
                run.runId(),
                watermark,
                run.runId());
        markProjectionDesired(run.knowledgeBaseId(), "PGVECTOR", watermark);
        refreshVectorCheckpoint(run.knowledgeBaseId(), watermark);
        markProjectionDesired(run.knowledgeBaseId(), "NEO4J", watermark);
        refreshGraphCheckpoint(run.knowledgeBaseId());
        ontologyEvolutionService.afterPublish(run.knowledgeBaseId(), run.runId(), run.ontology());
        return publicationReceipt(run);
    }

    @Transactional
    public boolean failRun(RunContext run, String errorMessage) {
        var current = lockDocument(run.documentId());
        if (!Objects.equals(current.activeRunId(), run.expectedActiveRunId())
                || current.ingestFence() != run.fencingToken()) {
            return false;
        }
        var failed =
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_ingest_run
                        SET status = 'FAILED', error_message = ?,
                            finished_at = transaction_timestamp()
                        WHERE id = ? AND document_id = ? AND run_no = ?
                          AND fencing_token = ?
                          AND expected_active_run_id IS NOT DISTINCT FROM ?
                          AND status IN ('PROCESSING', 'READY')
                        """,
                        truncate(errorMessage),
                        run.runId(),
                        run.documentId(),
                        run.runNo(),
                        run.fencingToken(),
                        run.expectedActiveRunId());
        if (failed != 1) {
            return false;
        }
        var documentFailed =
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_document
                        SET status = 3, chunk_count = 0, error_message = ?,
                            update_time = transaction_timestamp()
                        WHERE id = ? AND ingest_fence = ?
                          AND active_run_id IS NOT DISTINCT FROM ?
                        """,
                        truncate(errorMessage),
                        run.documentId(),
                        run.fencingToken(),
                        run.expectedActiveRunId());
        if (documentFailed != 1) {
            throw new IllegalStateException("知识代际失败状态 CAS 失败");
        }
        return true;
    }

    @Transactional
    public void revokeDocument(Long documentId) {
        var row =
                jdbcTemplate.queryForObject(
                        "SELECT knowledge_base_id, active_run_id FROM ai_knowledge_document WHERE id = ? FOR UPDATE",
                        (rs, rowNum) ->
                                new RevokedSource(rs.getLong(1), rs.getObject(2, UUID.class)),
                        documentId);
        if (row == null || row.activeRunId() == null) {
            return;
        }
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_fact_evidence assertion
                SET expired_at = transaction_timestamp(),
                    expiration_reason = 'SOURCE_REVOKED'
                FROM ai_knowledge_evidence evidence
                WHERE assertion.evidence_id = evidence.id
                  AND evidence.run_id = ?
                  AND assertion.recorded_at IS NOT NULL
                  AND assertion.expired_at IS NULL
                """,
                row.activeRunId());
        jdbcTemplate.update(
                "UPDATE ai_knowledge_document SET active_run_id = NULL WHERE id = ?", documentId);
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_ingest_run
                SET status = 'SUPERSEDED', finished_at = transaction_timestamp()
                WHERE id = ? AND status = 'PUBLISHED'
                """,
                row.activeRunId());
        // 撤销后的向量不再可检索，直接删除，避免残留在 HNSW 索引中挤占检索 topK
        jdbcTemplate.update(
                "DELETE FROM ai_knowledge_embedding WHERE run_id = ?", row.activeRunId());
        var watermark = incrementProjectionWatermark(row.knowledgeBaseId());
        insertRevocationEvent(
                "document:" + documentId + ":revoke:" + row.activeRunId(),
                row.knowledgeBaseId(),
                row.activeRunId(),
                watermark);
        markProjectionDesired(row.knowledgeBaseId(), "PGVECTOR", watermark);
        refreshVectorCheckpoint(row.knowledgeBaseId(), watermark);
        markProjectionDesired(row.knowledgeBaseId(), "NEO4J", watermark);
        markSummaryStale(row.knowledgeBaseId());
        markCommunitiesStale(
                row.knowledgeBaseId(), "DOCUMENT_REVOKED", COMMUNITIES_BY_DOCUMENT, documentId);
    }

    /** 标记知识库涵盖主题待重算；值为最近一次文档变更时间，由汇总任务按该值 CAS 清除。 */
    public void markSummaryStale(Long knowledgeBaseId) {
        jdbcTemplate.update(
                "UPDATE ai_knowledge_base SET ai_summary_stale_at = transaction_timestamp() WHERE id = ?",
                knowledgeBaseId);
    }

    // ------------------------------------------------------------------ 社区待重算与失效（AAF-130）
    // 只写 ai_knowledge_base 与 ai_knowledge_community，不依赖 kn/community 包；与原事务同提交

    /** 已发布代际中映射到指定文档的底层社区。 */
    private static final String COMMUNITIES_BY_DOCUMENT =
            """
            SELECT cc.community_id FROM ai_knowledge_community_chunk cc
            JOIN published p ON p.id = cc.generation_id
            WHERE cc.document_id = ?
            """;

    /** 已发布代际中映射到指定分块（stable_id）的底层社区。 */
    private static final String COMMUNITIES_BY_CHUNK =
            """
            SELECT cc.community_id FROM ai_knowledge_community_chunk cc
            JOIN published p ON p.id = cc.generation_id
            WHERE cc.chunk_id = ?
            """;

    /** 已发布代际中指定实体所属的各层社区。 */
    private static final String COMMUNITIES_BY_ENTITIES =
            """
            SELECT ec.community_id FROM ai_knowledge_entity_community ec
            JOIN published p ON p.id = ec.generation_id
            WHERE ec.entity_id = ANY(CAST(? AS uuid[]))
            """;

    /**
     * 标记知识库社区待重算（仅已开启社区的库）；值为最近一次图变更时间，社区调度防抖后计算，发布时按读取值 CAS 清除。
     *
     * <p>写入点：增量投影完成、全量图重建成功与各失效挂点。
     */
    public void markCommunityStale(Long knowledgeBaseId) {
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_base SET community_stale_at = transaction_timestamp()
                WHERE id = ? AND community_enabled AND deleted = false
                """,
                knowledgeBaseId);
    }

    /**
     * 开启社区时请求首轮计算。调用方在同一事务内把 {@code community_enabled} 置为 true，但实体尚未写回，因此不按该列过滤；事务回滚时标记一并回滚。
     */
    public void requestCommunityRebuild(Long knowledgeBaseId) {
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_base SET community_stale_at = transaction_timestamp()
                WHERE id = ? AND deleted = false
                """,
                knowledgeBaseId);
    }

    /**
     * 实体合并失效挂点（AAF-122 回填步骤 j2）：败者与幸存者在已发布代际所属社区及其上层置 STALE，并写待重算标记。须在回填事务内调用。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void markMergedEntityCommunitiesStale(
            Long knowledgeBaseId, List<EntityMerge> merges) {
        if (merges.isEmpty()) {
            return;
        }
        var entityIds = new LinkedHashSet<UUID>();
        merges.forEach(
                merge -> {
                    entityIds.add(merge.loserId());
                    entityIds.add(merge.survivorId());
                });
        markCommunitiesStale(
                knowledgeBaseId, "ENTITY_MERGED", COMMUNITIES_BY_ENTITIES, uuidArray(entityIds));
    }

    /**
     * 已发布代际中命中的社区及其全部上层社区置 STALE，并写待重算标记。检索排除 STALE 社区；发布新代际时其包含的社区恢复 ACTIVE。
     *
     * @param hitSql 选出命中社区 id 的子查询，可引用 CTE {@code published}（该库已发布代际）
     */
    private void markCommunitiesStale(
            Long knowledgeBaseId, String reason, String hitSql, Object hitArg) {
        jdbcTemplate.update(
                """
                WITH RECURSIVE published AS (
                    SELECT id FROM ai_knowledge_community_generation
                    WHERE knowledge_base_id = ? AND status = 'PUBLISHED'),
                hit AS (%s),
                affected AS (
                    SELECT m.community_id, m.parent_community_id
                    FROM ai_knowledge_community_membership m
                    JOIN published p ON p.id = m.generation_id
                    WHERE m.community_id IN (SELECT community_id FROM hit)
                    UNION
                    SELECT m.community_id, m.parent_community_id
                    FROM ai_knowledge_community_membership m
                    JOIN published p ON p.id = m.generation_id
                    JOIN affected a ON a.parent_community_id = m.community_id)
                UPDATE ai_knowledge_community c
                SET status = 'STALE', stale_reason = ?, updated_at = CURRENT_TIMESTAMP
                WHERE c.id IN (SELECT community_id FROM affected) AND c.status = 'ACTIVE'
                """
                        .formatted(hitSql),
                knowledgeBaseId,
                hitArg,
                reason);
        markCommunityStale(knowledgeBaseId);
    }

    private PublishState lockDocument(Long documentId) {
        return Objects.requireNonNull(
                jdbcTemplate.queryForObject(
                        "SELECT active_run_id, ingest_fence FROM ai_knowledge_document WHERE id = ? FOR UPDATE",
                        (rs, rowNum) ->
                                new PublishState(rs.getObject(1, UUID.class), rs.getLong(2)),
                        documentId));
    }

    private void requirePublishFence(RunContext run, PublishState current) {
        if (!Objects.equals(current.activeRunId(), run.expectedActiveRunId())
                || current.ingestFence() != run.fencingToken()) {
            throw new IllegalStateException("知识代际发布 fencing 校验失败，拒绝迟到任务回切");
        }
    }

    private String runStatus(RunContext run) {
        return jdbcTemplate.queryForObject(
                """
                SELECT status
                FROM ai_knowledge_ingest_run
                WHERE id = ? AND document_id = ? AND knowledge_base_id = ? AND run_no = ?
                  AND fencing_token = ?
                  AND expected_active_run_id IS NOT DISTINCT FROM ?
                """,
                String.class,
                run.runId(),
                run.documentId(),
                run.knowledgeBaseId(),
                run.runNo(),
                run.fencingToken(),
                run.expectedActiveRunId());
    }

    private PublishReceipt publicationReceipt(RunContext run) {
        return Objects.requireNonNull(
                jdbcTemplate.queryForObject(
                        """
                        SELECT (SELECT COUNT(*) FROM ai_knowledge_chunk chunk
                                WHERE chunk.run_id = ?) AS chunk_count,
                               (SELECT COUNT(DISTINCT assertion.fact_id)
                                FROM ai_knowledge_fact_evidence assertion
                                JOIN ai_knowledge_evidence evidence
                                  ON evidence.id = assertion.evidence_id
                                WHERE evidence.run_id = ?) AS fact_count,
                               base.projection_watermark
                        FROM ai_knowledge_base base
                        WHERE base.id = ?
                        """,
                        (rs, rowNum) ->
                                new PublishReceipt(rs.getInt(1), rs.getInt(2), rs.getLong(3)),
                        run.runId(),
                        run.runId(),
                        run.knowledgeBaseId()));
    }

    private long incrementProjectionWatermark(Long knowledgeBaseId) {
        return Objects.requireNonNull(
                jdbcTemplate.queryForObject(
                        """
                        UPDATE ai_knowledge_base
                        SET projection_watermark = projection_watermark + 1
                        WHERE id = ? AND deleted = false
                        RETURNING projection_watermark
                        """,
                        Long.class,
                        knowledgeBaseId));
    }

    private void insertRevocationEvent(
            String eventKey, Long knowledgeBaseId, UUID runId, long watermark) {
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_graph_outbox
                    (event_key, knowledge_base_id, aggregate_type, aggregate_id, run_id,
                     projection_watermark, event_type)
                VALUES (?, ?, 'DOCUMENT', ?, ?, ?, 'DOCUMENT_REVOKED')
                ON CONFLICT (event_key) DO NOTHING
                """,
                eventKey,
                knowledgeBaseId,
                runId,
                runId,
                watermark);
    }

    private void markProjectionDesired(
            Long knowledgeBaseId, String projectionKind, long watermark) {
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_projection_checkpoint
                    (knowledge_base_id, projection_kind, desired_watermark,
                     applied_watermark, status)
                VALUES (?, ?, ?, 0, 'DEGRADED')
                ON CONFLICT (knowledge_base_id, projection_kind) DO UPDATE SET
                    desired_watermark = GREATEST(
                        ai_knowledge_projection_checkpoint.desired_watermark,
                        EXCLUDED.desired_watermark),
                    status = 'DEGRADED', error_message = NULL,
                    updated_at = CURRENT_TIMESTAMP
                """,
                knowledgeBaseId,
                projectionKind,
                watermark);
    }

    private void refreshVectorCheckpoint(Long knowledgeBaseId, long watermark) {
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_projection_checkpoint checkpoint
                SET applied_watermark = ?, status = 'READY', error_message = NULL,
                    updated_at = CURRENT_TIMESTAMP
                FROM ai_knowledge_base base
                WHERE checkpoint.knowledge_base_id = base.id
                  AND checkpoint.knowledge_base_id = ?
                  AND checkpoint.projection_kind = 'PGVECTOR'
                  AND checkpoint.desired_watermark = ?
                  AND base.projection_watermark = ?
                  AND NOT EXISTS (
                      (SELECT chunk.stable_id
                       FROM ai_knowledge_chunk chunk
                       JOIN ai_knowledge_document document
                         ON document.id = chunk.document_id
                        AND document.active_run_id = chunk.run_id
                        AND document.deleted = false
                       WHERE chunk.knowledge_base_id = base.id)
                      EXCEPT
                      (SELECT DISTINCT embedding.chunk_id
                       FROM ai_knowledge_embedding embedding
                       JOIN ai_knowledge_document document
                         ON document.id = embedding.document_id
                        AND document.active_run_id = embedding.run_id
                        AND document.deleted = false
                       WHERE embedding.knowledge_base_pk = base.id))
                  AND NOT EXISTS (
                      (SELECT DISTINCT embedding.chunk_id
                       FROM ai_knowledge_embedding embedding
                       JOIN ai_knowledge_document document
                         ON document.id = embedding.document_id
                        AND document.active_run_id = embedding.run_id
                        AND document.deleted = false
                       WHERE embedding.knowledge_base_pk = base.id)
                      EXCEPT
                      (SELECT chunk.stable_id
                       FROM ai_knowledge_chunk chunk
                       JOIN ai_knowledge_document document
                         ON document.id = chunk.document_id
                        AND document.active_run_id = chunk.run_id
                        AND document.deleted = false
                       WHERE chunk.knowledge_base_id = base.id))
                """,
                watermark,
                knowledgeBaseId,
                watermark,
                watermark);
    }

    public List<SearchCandidate> keywordSearch(
            String query, Set<UUID> knowledgeBaseIds, SourceFilters filters, int topK) {
        if (knowledgeBaseIds.isEmpty()) {
            return List.of();
        }
        return jdbcTemplate.query(
                """
                SELECT c.stable_id, c.content,
                       ts_rank(to_tsvector('simple', c.content), plainto_tsquery('simple', ?)) AS rank
                FROM ai_knowledge_chunk c
                JOIN ai_knowledge_document d ON d.id = c.document_id AND d.active_run_id = c.run_id
                JOIN ai_knowledge_base b ON b.id = c.knowledge_base_id AND b.deleted = false
                WHERE b.stable_id = ANY(CAST(? AS uuid[]))
                  AND d.deleted = false
                  AND c.enabled
                  AND (CAST(? AS text[]) = '{}'::text[] OR d.source_type = ANY(CAST(? AS text[])))
                  AND (CAST(? AS text[]) = '{}'::text[] OR d.source_key = ANY(CAST(? AS text[])))
                  AND (CAST(? AS uuid[]) = '{}'::uuid[] OR d.stable_id = ANY(CAST(? AS uuid[])))
                  AND to_tsvector('simple', c.content) @@ plainto_tsquery('simple', ?)
                ORDER BY rank DESC, c.stable_id
                LIMIT ?
                """,
                (rs, rowNum) ->
                        new SearchCandidate(
                                rs.getObject(1, UUID.class), rs.getString(2), rs.getDouble(3)),
                query,
                uuidArray(knowledgeBaseIds),
                textArray(filters.sourceTypes()),
                textArray(filters.sourceTypes()),
                textArray(filters.sourceKeys()),
                textArray(filters.sourceKeys()),
                uuidArray(filters.documentIds()),
                uuidArray(filters.documentIds()),
                query,
                topK);
    }

    public List<GraphCandidate> graphCandidates(
            Set<String> factKeys, Set<UUID> knowledgeBaseIds, SourceFilters filters, int topK) {
        if (factKeys.isEmpty() || knowledgeBaseIds.isEmpty()) {
            return List.of();
        }
        return jdbcTemplate.query(
                """
                SELECT c.stable_id, c.content, f.id, e.id
                FROM ai_knowledge_fact f
                JOIN ai_knowledge_fact_evidence assertion ON assertion.fact_id = f.id
                JOIN ai_knowledge_evidence e ON e.id = assertion.evidence_id
                JOIN ai_knowledge_chunk c ON c.stable_id = e.focus_chunk_id
                JOIN ai_knowledge_document d ON d.id = c.document_id AND d.active_run_id = e.run_id
                JOIN ai_knowledge_base b ON b.id = f.knowledge_base_id
                WHERE f.fact_key = ANY(string_to_array(?, ','))
                  AND b.stable_id = ANY(CAST(? AS uuid[]))
                  AND d.deleted = false
                  AND c.enabled
                  AND assertion.recorded_at IS NOT NULL
                  AND assertion.expired_at IS NULL
                  AND (assertion.valid_at IS NULL
                       OR assertion.valid_at <= CURRENT_TIMESTAMP)
                  AND (assertion.invalid_at IS NULL
                       OR assertion.invalid_at > CURRENT_TIMESTAMP)
                  AND (CAST(? AS text[]) = '{}'::text[] OR d.source_type = ANY(CAST(? AS text[])))
                  AND (CAST(? AS text[]) = '{}'::text[] OR d.source_key = ANY(CAST(? AS text[])))
                  AND (CAST(? AS uuid[]) = '{}'::uuid[] OR d.stable_id = ANY(CAST(? AS uuid[])))
                ORDER BY f.confidence DESC, c.stable_id
                LIMIT ?
                """,
                (rs, rowNum) ->
                        new GraphCandidate(
                                rs.getObject(1, UUID.class),
                                rs.getString(2),
                                rs.getObject(3, UUID.class),
                                rs.getObject(4, UUID.class)),
                String.join(",", factKeys),
                uuidArray(knowledgeBaseIds),
                textArray(filters.sourceTypes()),
                textArray(filters.sourceTypes()),
                textArray(filters.sourceKeys()),
                textArray(filters.sourceKeys()),
                uuidArray(filters.documentIds()),
                uuidArray(filters.documentIds()),
                topK);
    }

    public Optional<SourceRef> sourceRef(
            UUID chunkId,
            Set<UUID> factIds,
            Set<UUID> evidenceIds,
            Set<UUID> authorizedKnowledgeBaseIds,
            SourceFilters filters) {
        if (authorizedKnowledgeBaseIds.isEmpty()) {
            return Optional.empty();
        }
        return jdbcTemplate
                .query(
                        """
                        SELECT b.stable_id, b.name, b.visibility, d.stable_id, d.source_type,
                               d.source_key, d.source_uri, c.run_id, c.stable_id,
                               validated.fact_ids, validated.evidence_ids
                        FROM ai_knowledge_chunk c
                        JOIN ai_knowledge_document d ON d.id = c.document_id
                            AND d.active_run_id = c.run_id AND d.deleted = false
                        JOIN ai_knowledge_base b ON b.id = c.knowledge_base_id AND b.deleted = false
                        LEFT JOIN LATERAL (
                            SELECT array_agg(DISTINCT fe.fact_id) AS fact_ids,
                                   array_agg(DISTINCT e.id) AS evidence_ids
                            FROM ai_knowledge_fact_evidence fe
                            JOIN ai_knowledge_fact f
                              ON f.id = fe.fact_id
                             AND f.knowledge_base_id = c.knowledge_base_id
                            JOIN ai_knowledge_evidence e
                              ON e.id = fe.evidence_id
                             AND e.knowledge_base_id = c.knowledge_base_id
                             AND e.document_id = c.document_id
                             AND e.run_id = c.run_id
                             AND e.focus_chunk_id = c.stable_id
                            WHERE fe.fact_id = ANY(CAST(? AS uuid[]))
                              AND e.id = ANY(CAST(? AS uuid[]))
                              AND fe.recorded_at IS NOT NULL
                              AND fe.expired_at IS NULL
                              AND (fe.valid_at IS NULL OR fe.valid_at <= CURRENT_TIMESTAMP)
                              AND (fe.invalid_at IS NULL OR fe.invalid_at > CURRENT_TIMESTAMP)
                        ) validated ON TRUE
                        WHERE c.stable_id = ?
                          AND c.enabled
                          AND b.stable_id = ANY(CAST(? AS uuid[]))
                          AND (CAST(? AS text[]) = '{}'::text[] OR d.source_type = ANY(CAST(? AS text[])))
                          AND (CAST(? AS text[]) = '{}'::text[] OR d.source_key = ANY(CAST(? AS text[])))
                          AND (CAST(? AS uuid[]) = '{}'::uuid[] OR d.stable_id = ANY(CAST(? AS uuid[])))
                          AND ((cardinality(CAST(? AS uuid[])) = 0
                                AND cardinality(CAST(? AS uuid[])) = 0)
                               OR validated.fact_ids IS NOT NULL)
                        """,
                        (rs, rowNum) ->
                                new SourceRef(
                                        rs.getObject(1, UUID.class),
                                        rs.getString(2),
                                        Visibility.valueOf(rs.getString(3)),
                                        rs.getObject(4, UUID.class),
                                        rs.getString(5),
                                        rs.getString(6),
                                        rs.getString(7),
                                        rs.getObject(8, UUID.class),
                                        rs.getObject(9, UUID.class),
                                        uuidSet(rs.getArray(10)),
                                        uuidSet(rs.getArray(11))),
                        uuidArray(factIds),
                        uuidArray(evidenceIds),
                        chunkId,
                        uuidArray(authorizedKnowledgeBaseIds),
                        textArray(filters.sourceTypes()),
                        textArray(filters.sourceTypes()),
                        textArray(filters.sourceKeys()),
                        textArray(filters.sourceKeys()),
                        uuidArray(filters.documentIds()),
                        uuidArray(filters.documentIds()),
                        uuidArray(factIds),
                        uuidArray(evidenceIds))
                .stream()
                .findFirst();
    }

    public List<UUID> currentFactIdsForRunExclusion(UUID revokedRunId) {
        return jdbcTemplate.query(
                """
                SELECT DISTINCT f.id
                FROM ai_knowledge_fact f
                JOIN ai_knowledge_fact_evidence fe ON fe.fact_id = f.id
                JOIN ai_knowledge_evidence revoked ON revoked.id = fe.evidence_id
                WHERE revoked.run_id = ?
                  AND NOT EXISTS (
                      SELECT 1
                      FROM ai_knowledge_fact_evidence current_fe
                      JOIN ai_knowledge_evidence current_e ON current_e.id = current_fe.evidence_id
                      JOIN ai_knowledge_document current_d
                        ON current_d.active_run_id = current_e.run_id AND current_d.deleted = false
                      JOIN ai_knowledge_chunk current_c
                        ON current_c.stable_id = current_e.focus_chunk_id AND current_c.enabled
                      WHERE current_fe.fact_id = f.id
                        AND current_fe.recorded_at IS NOT NULL
                        AND current_fe.expired_at IS NULL
                        AND (current_fe.valid_at IS NULL
                             OR current_fe.valid_at <= CURRENT_TIMESTAMP)
                        AND (current_fe.invalid_at IS NULL
                             OR current_fe.invalid_at > CURRENT_TIMESTAMP))
                ORDER BY f.id
                """,
                (rs, rowNum) -> rs.getObject(1, UUID.class),
                revokedRunId);
    }

    public List<UUID> currentFactIds(UUID knowledgeBaseId) {
        return jdbcTemplate.query(
                """
                SELECT DISTINCT f.id
                FROM ai_knowledge_fact f
                JOIN ai_knowledge_base b ON b.id = f.knowledge_base_id
                JOIN ai_knowledge_fact_evidence assertion ON assertion.fact_id = f.id
                JOIN ai_knowledge_evidence e ON e.id = assertion.evidence_id
                JOIN ai_knowledge_document d ON d.active_run_id = e.run_id AND d.deleted = false
                JOIN ai_knowledge_chunk ec ON ec.stable_id = e.focus_chunk_id AND ec.enabled
                WHERE b.stable_id = ?
                  AND f.object_kind = 'ENTITY' AND f.classification = 'CLASSIFIED'
                  AND assertion.recorded_at IS NOT NULL
                  AND assertion.expired_at IS NULL
                  AND (assertion.valid_at IS NULL
                       OR assertion.valid_at <= CURRENT_TIMESTAMP)
                  AND (assertion.invalid_at IS NULL
                       OR assertion.invalid_at > CURRENT_TIMESTAMP)
                ORDER BY f.id
                """,
                (rs, rowNum) -> rs.getObject(1, UUID.class),
                knowledgeBaseId);
    }

    public List<UUID> factIds(UUID knowledgeBaseId, KnowledgeTemporalScope scope) {
        Objects.requireNonNull(scope, "scope 不能为空");
        return jdbcTemplate.query(
                """
                SELECT DISTINCT f.id
                FROM ai_knowledge_fact f
                JOIN ai_knowledge_base b ON b.id = f.knowledge_base_id
                JOIN ai_knowledge_fact_evidence assertion ON assertion.fact_id = f.id
                JOIN ai_knowledge_evidence e ON e.id = assertion.evidence_id
                JOIN ai_knowledge_document d ON d.id = e.document_id AND d.deleted = false
                WHERE b.stable_id = ?
                  AND (assertion.valid_at IS NULL OR assertion.valid_at <= ?)
                  AND (assertion.invalid_at IS NULL OR assertion.invalid_at > ?)
                  AND assertion.recorded_at <= ?
                  AND (assertion.expired_at IS NULL OR assertion.expired_at > ?)
                ORDER BY f.id
                """,
                (rs, rowNum) -> rs.getObject(1, UUID.class),
                knowledgeBaseId,
                scope.validAt(),
                scope.validAt(),
                scope.knownAt(),
                scope.knownAt());
    }

    public Optional<FactProjection> currentFactProjection(UUID factId) {
        return jdbcTemplate
                .query(
                        """
                        SELECT f.id, f.fact_key, b.stable_id, r.display_name, f.confidence,
                               s.id, s.canonical_name, st.code, s.description,
                               o.id, o.canonical_name, ot.code, o.description,
                               array_agg(DISTINCT e.id),
                               array_agg(DISTINCT d.source_type),
                               array_remove(array_agg(DISTINCT d.source_key), NULL),
                               array_agg(DISTINCT d.stable_id),
                               r.id, r.code, st.id, st.display_name, ot.id, ot.display_name
                        FROM ai_knowledge_fact f
                        JOIN ai_knowledge_base b ON b.id = f.knowledge_base_id
                        JOIN ai_knowledge_relation_type r ON r.id = f.relation_type_id
                        JOIN ai_knowledge_entity s ON s.id = f.subject_entity_id
                        JOIN ai_knowledge_entity_type st ON st.id = s.entity_type_id
                        JOIN ai_knowledge_entity o ON o.id = f.object_entity_id
                        JOIN ai_knowledge_entity_type ot ON ot.id = o.entity_type_id
                        JOIN ai_knowledge_fact_evidence assertion ON assertion.fact_id = f.id
                        JOIN ai_knowledge_evidence e ON e.id = assertion.evidence_id
                        JOIN ai_knowledge_document d ON d.active_run_id = e.run_id AND d.deleted = false
                        JOIN ai_knowledge_chunk ec ON ec.stable_id = e.focus_chunk_id AND ec.enabled
                        WHERE f.id = ? AND f.object_kind = 'ENTITY'
                          AND f.classification = 'CLASSIFIED'
                          AND assertion.recorded_at IS NOT NULL
                          AND assertion.expired_at IS NULL
                          AND (assertion.valid_at IS NULL
                               OR assertion.valid_at <= CURRENT_TIMESTAMP)
                          AND (assertion.invalid_at IS NULL
                               OR assertion.invalid_at > CURRENT_TIMESTAMP)
                        GROUP BY f.id, b.stable_id, r.id, s.id, st.id, o.id, ot.id
                        """,
                        (rs, rowNum) -> mapFactProjection(rs),
                        factId)
                .stream()
                .findFirst();
    }

    public Set<UUID> currentEntityIds(UUID knowledgeBaseId) {
        return Set.copyOf(
                jdbcTemplate.query(
                        """
                        SELECT DISTINCT entity_id
                        FROM (
                            SELECT f.subject_entity_id AS entity_id
                            FROM ai_knowledge_fact f
                            JOIN ai_knowledge_base b ON b.id = f.knowledge_base_id
                            JOIN ai_knowledge_fact_evidence assertion ON assertion.fact_id = f.id
                            JOIN ai_knowledge_evidence e ON e.id = assertion.evidence_id
                            JOIN ai_knowledge_document d
                              ON d.active_run_id = e.run_id AND d.deleted = false
                            JOIN ai_knowledge_chunk ec
                              ON ec.stable_id = e.focus_chunk_id AND ec.enabled
                            WHERE b.stable_id = ? AND f.object_kind = 'ENTITY'
                              AND f.classification = 'CLASSIFIED'
                              AND assertion.recorded_at IS NOT NULL
                              AND assertion.expired_at IS NULL
                              AND (assertion.valid_at IS NULL
                                   OR assertion.valid_at <= CURRENT_TIMESTAMP)
                              AND (assertion.invalid_at IS NULL
                                   OR assertion.invalid_at > CURRENT_TIMESTAMP)
                            UNION
                            SELECT f.object_entity_id AS entity_id
                            FROM ai_knowledge_fact f
                            JOIN ai_knowledge_base b ON b.id = f.knowledge_base_id
                            JOIN ai_knowledge_fact_evidence assertion ON assertion.fact_id = f.id
                            JOIN ai_knowledge_evidence e ON e.id = assertion.evidence_id
                            JOIN ai_knowledge_document d
                              ON d.active_run_id = e.run_id AND d.deleted = false
                            JOIN ai_knowledge_chunk ec
                              ON ec.stable_id = e.focus_chunk_id AND ec.enabled
                            WHERE b.stable_id = ? AND f.object_kind = 'ENTITY'
                              AND f.classification = 'CLASSIFIED'
                              AND assertion.recorded_at IS NOT NULL
                              AND assertion.expired_at IS NULL
                              AND (assertion.valid_at IS NULL
                                   OR assertion.valid_at <= CURRENT_TIMESTAMP)
                              AND (assertion.invalid_at IS NULL
                                   OR assertion.invalid_at > CURRENT_TIMESTAMP)
                        ) current_entities
                        ORDER BY entity_id
                        """,
                        (rs, rowNum) -> rs.getObject(1, UUID.class),
                        knowledgeBaseId,
                        knowledgeBaseId));
    }

    /** 文档当前发布代际的分块（按序号分页）。 */
    public List<DocumentChunkView> documentChunks(
            Long documentId, UUID activeRunId, int offset, int limit) {
        return jdbcTemplate.query(
                """
                SELECT stable_id, chunk_index, content, token_count, section_path, page_no, enabled
                FROM ai_knowledge_chunk
                WHERE document_id = ? AND run_id = ?
                ORDER BY chunk_index
                OFFSET ? LIMIT ?
                """,
                (rs, rowNum) ->
                        new DocumentChunkView(
                                rs.getObject(1, UUID.class),
                                rs.getInt(2),
                                rs.getString(3),
                                rs.getInt(4),
                                rs.getString(5),
                                (Integer) rs.getObject(6),
                                rs.getBoolean(7)),
                documentId,
                activeRunId,
                offset,
                limit);
    }

    public long countDocumentChunks(Long documentId, UUID activeRunId) {
        var count =
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM ai_knowledge_chunk WHERE document_id = ? AND run_id = ?",
                        Long.class,
                        documentId,
                        activeRunId);
        return count == null ? 0 : count;
    }

    /**
     * 启用或停用当前发布代际中的分块。
     *
     * <p>检索侧在 SQL 中直接按 {@code enabled} 过滤；图谱侧推进投影水位并为该分块证据涉及的事实写入 FACT_UPSERT 事件， 投影时事实若已无启用证据支撑则从
     * Neo4j 删除，否则刷新证据集合。
     *
     * @return 分块不存在或不属于当前代际时返回 false；状态未变化时直接返回 true
     */
    @Transactional
    public boolean setChunkEnabled(Long documentId, UUID chunkId, boolean enabled) {
        var current = lockDocument(documentId);
        if (current.activeRunId() == null) {
            return false;
        }
        var state =
                jdbcTemplate
                        .query(
                                """
                                SELECT knowledge_base_id, enabled FROM ai_knowledge_chunk
                                WHERE stable_id = ? AND document_id = ? AND run_id = ?
                                FOR UPDATE
                                """,
                                (rs, rowNum) -> Map.entry(rs.getLong(1), rs.getBoolean(2)),
                                chunkId,
                                documentId,
                                current.activeRunId())
                        .stream()
                        .findFirst();
        if (state.isEmpty()) {
            return false;
        }
        if (state.get().getValue() == enabled) {
            return true;
        }
        var knowledgeBaseId = state.get().getKey();
        jdbcTemplate.update(
                "UPDATE ai_knowledge_chunk SET enabled = ? WHERE stable_id = ?", enabled, chunkId);
        var watermark = incrementProjectionWatermark(knowledgeBaseId);
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_graph_outbox
                    (event_key, knowledge_base_id, aggregate_type, aggregate_id, run_id,
                     projection_watermark, event_type)
                SELECT DISTINCT 'fact:' || f.fact_key || ':chunk:' || CAST(? AS text)
                                    || ':w' || CAST(? AS text),
                       f.knowledge_base_id, 'FACT', f.id, e.run_id, ?, 'FACT_UPSERT'
                FROM ai_knowledge_fact f
                JOIN ai_knowledge_fact_evidence assertion ON assertion.fact_id = f.id
                JOIN ai_knowledge_evidence e ON e.id = assertion.evidence_id
                WHERE e.focus_chunk_id = ?
                  AND assertion.recorded_at IS NOT NULL
                  AND assertion.expired_at IS NULL
                ON CONFLICT (event_key) DO NOTHING
                """,
                chunkId,
                watermark,
                watermark,
                chunkId);
        // 向量不随启停变化（检索时按 enabled 过滤），仅推进水位并复核一致性
        markProjectionDesired(knowledgeBaseId, "PGVECTOR", watermark);
        refreshVectorCheckpoint(knowledgeBaseId, watermark);
        markProjectionDesired(knowledgeBaseId, "NEO4J", watermark);
        refreshGraphCheckpoint(knowledgeBaseId);
        if (enabled) {
            markCommunityStale(knowledgeBaseId);
        } else {
            markCommunitiesStale(knowledgeBaseId, "CHUNK_DISABLED", COMMUNITIES_BY_CHUNK, chunkId);
        }
        return true;
    }

    // ------------------------------------------------------------------ 本体回填（实例收敛）
    // 以下方法由 OntologyBackfillService 在持有本体行锁的单个事务内按步骤调用（design"回填"a-k）

    /** 回填中合并的实体：败者并入幸存者。 */
    public record EntityMerge(UUID loserId, UUID survivorId) {}

    /**
     * 关系候选的转正目标。
     *
     * @param inverse 候选写法是目标关系的反向写法（反向写法不能用于字面值客体，这类事实保持未归类）
     * @param swap 是否交换主客体（反向且目标不对称）
     */
    public record RelationCandidateTarget(
            UUID candidateId, UUID relationTypeId, boolean inverse, boolean swap) {}

    /** 关系类型的当前约束；类型 ID 集合已展开后代，为空表示该角色不限。 */
    public record RelationConstraint(
            UUID relationTypeId,
            Set<UUID> subjectTypeIds,
            Set<UUID> objectTypeIds,
            boolean allowsEntityObject,
            boolean allowsLiteralObject) {}

    /** 事实键收敛结果：mergedFactIds 为并入幸存者后被删除的事实。 */
    public record FactKeyConvergence(int rekeyed, Set<UUID> mergedFactIds) {}

    private record KeyedRow(UUID id, String newKey, String currentKey) {}

    /**
     * 步骤 a、b：实体类型收敛。先把关联已终结类型候选（PROMOTED / MAPPED）的实体改为候选目标并清空 {@code type_candidate_id}，再把仍指向非生效类型的实体沿重定向改为生效目标。只处理未合并实体。
     *
     * @param candidateTargets 类型候选 ID → 生效实体类型 ID
     * @param typeRedirects 非生效实体类型 ID → 生效实体类型 ID
     * @return 类型或候选被改写的实体
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<UUID> retypeEntities(
            Long knowledgeBaseId, Map<UUID, UUID> candidateTargets, Map<UUID, UUID> typeRedirects) {
        var changed = new LinkedHashSet<UUID>();
        if (!candidateTargets.isEmpty()) {
            var sources = new ArrayList<UUID>();
            var targets = new ArrayList<UUID>();
            candidateTargets.forEach(
                    (source, target) -> {
                        sources.add(source);
                        targets.add(target);
                    });
            changed.addAll(
                    jdbcTemplate.queryForList(
                            """
                            UPDATE ai_knowledge_entity e
                            SET entity_type_id = m.target_id, type_candidate_id = NULL,
                                updated_at = CURRENT_TIMESTAMP
                            FROM unnest(CAST(? AS uuid[]), CAST(? AS uuid[])) AS m(source_id, target_id)
                            WHERE e.knowledge_base_id = ? AND e.merged_into_id IS NULL
                              AND e.type_candidate_id = m.source_id
                            RETURNING e.id
                            """,
                            UUID.class,
                            uuidArray(sources),
                            uuidArray(targets),
                            knowledgeBaseId));
        }
        if (!typeRedirects.isEmpty()) {
            var sources = new ArrayList<UUID>();
            var targets = new ArrayList<UUID>();
            typeRedirects.forEach(
                    (source, target) -> {
                        sources.add(source);
                        targets.add(target);
                    });
            changed.addAll(
                    jdbcTemplate.queryForList(
                            """
                            UPDATE ai_knowledge_entity e
                            SET entity_type_id = m.target_id, updated_at = CURRENT_TIMESTAMP
                            FROM unnest(CAST(? AS uuid[]), CAST(? AS uuid[])) AS m(source_id, target_id)
                            WHERE e.knowledge_base_id = ? AND e.merged_into_id IS NULL
                              AND e.entity_type_id = m.source_id
                            RETURNING e.id
                            """,
                            UUID.class,
                            uuidArray(sources),
                            uuidArray(targets),
                            knowledgeBaseId));
        }
        return changed;
    }

    /**
     * 步骤 c：按当前类型重算实体键（{@link #entityKey}，别名取 {@code normalize(canonical_name)}，与写入时一致）。新键已被其他实体占用时合并：幸存者为已占用者，败者
     * {@code merged_into_id = 幸存者}、{@code entity_key = 'merged:' || id}，别名迁移到幸存者，败者向量删除。
     *
     * <p>先把所有待改键实体挪到临时键 {@code rekey:{id}}，再按创建顺序逐个落键，避免"A 的新键正被同样待改键的 B 占用"时误合并。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public List<EntityMerge> convergeEntityKeys(Long knowledgeBaseId, Set<UUID> entityIds) {
        if (entityIds.isEmpty()) {
            return List.of();
        }
        var changed =
                jdbcTemplate
                        .query(
                                """
                                SELECT id, canonical_name, entity_type_id, entity_key
                                FROM ai_knowledge_entity
                                WHERE knowledge_base_id = ? AND id = ANY(CAST(? AS uuid[]))
                                  AND merged_into_id IS NULL
                                ORDER BY created_at, id
                                """,
                                (rs, rowNum) ->
                                        new KeyedRow(
                                                rs.getObject(1, UUID.class),
                                                entityKey(
                                                        rs.getObject(3, UUID.class),
                                                        normalize(rs.getString(2))),
                                                rs.getString(4)),
                                knowledgeBaseId,
                                uuidArray(entityIds))
                        .stream()
                        .filter(row -> !row.newKey().equals(row.currentKey()))
                        .toList();
        for (var row : changed) {
            jdbcTemplate.update(
                    "UPDATE ai_knowledge_entity SET entity_key = 'rekey:' || CAST(id AS text) WHERE id = ?",
                    row.id());
        }
        var merges = new ArrayList<EntityMerge>();
        for (var row : changed) {
            var holder =
                    jdbcTemplate.queryForList(
                            """
                            SELECT id FROM ai_knowledge_entity
                            WHERE knowledge_base_id = ? AND entity_key = ? AND id <> ?
                            """,
                            UUID.class,
                            knowledgeBaseId,
                            row.newKey(),
                            row.id());
            if (holder.isEmpty()) {
                jdbcTemplate.update(
                        "UPDATE ai_knowledge_entity SET entity_key = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        row.newKey(),
                        row.id());
            } else {
                mergeEntity(knowledgeBaseId, row.id(), holder.getFirst());
                merges.add(new EntityMerge(row.id(), holder.getFirst()));
            }
        }
        return merges;
    }

    private void mergeEntity(Long knowledgeBaseId, UUID loserId, UUID survivorId) {
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_entity survivor
                SET description = COALESCE(survivor.description, loser.description),
                    updated_at = CURRENT_TIMESTAMP
                FROM ai_knowledge_entity loser
                WHERE survivor.id = ? AND loser.id = ?
                """,
                survivorId,
                loserId);
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_entity
                SET merged_into_id = ?, entity_key = 'merged:' || CAST(id AS text),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ? AND knowledge_base_id = ?
                """,
                survivorId,
                loserId,
                knowledgeBaseId);
        // 已并入败者的实体改指向幸存者，保持合并链只有一层
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_entity
                SET merged_into_id = ?, updated_at = CURRENT_TIMESTAMP
                WHERE knowledge_base_id = ? AND merged_into_id = ?
                """,
                survivorId,
                knowledgeBaseId,
                loserId);
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_entity_alias
                    (knowledge_base_id, entity_id, normalized_alias, confidence, source_run_id)
                SELECT knowledge_base_id, ?, normalized_alias, confidence, source_run_id
                FROM ai_knowledge_entity_alias
                WHERE knowledge_base_id = ? AND entity_id = ?
                ON CONFLICT (knowledge_base_id, normalized_alias, entity_id) DO NOTHING
                """,
                survivorId,
                knowledgeBaseId,
                loserId);
        jdbcTemplate.update(
                "DELETE FROM ai_knowledge_entity_alias WHERE knowledge_base_id = ? AND entity_id = ?",
                knowledgeBaseId,
                loserId);
        jdbcTemplate.update(
                "DELETE FROM ai_knowledge_entity_embedding WHERE knowledge_base_id = ? AND entity_id = ?",
                knowledgeBaseId,
                loserId);
    }

    /** 步骤 d：引用已合并实体的事实，主体与客体改指向幸存者。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<UUID> repointMergedEntityFacts(Long knowledgeBaseId) {
        var changed = new LinkedHashSet<UUID>();
        changed.addAll(
                jdbcTemplate.queryForList(
                        """
                        UPDATE ai_knowledge_fact f
                        SET subject_entity_id = e.merged_into_id, updated_at = CURRENT_TIMESTAMP
                        FROM ai_knowledge_entity e
                        WHERE f.knowledge_base_id = ? AND e.id = f.subject_entity_id
                          AND e.merged_into_id IS NOT NULL
                        RETURNING f.id
                        """,
                        UUID.class,
                        knowledgeBaseId));
        changed.addAll(
                jdbcTemplate.queryForList(
                        """
                        UPDATE ai_knowledge_fact f
                        SET object_entity_id = e.merged_into_id, updated_at = CURRENT_TIMESTAMP
                        FROM ai_knowledge_entity e
                        WHERE f.knowledge_base_id = ? AND e.id = f.object_entity_id
                          AND e.merged_into_id IS NOT NULL
                        RETURNING f.id
                        """,
                        UUID.class,
                        knowledgeBaseId));
        return changed;
    }

    /** 步骤 e（合并）：指向已合并关系类型的事实改为生效目标关系。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<UUID> redirectRelations(Long knowledgeBaseId, Map<UUID, UUID> relationRedirects) {
        if (relationRedirects.isEmpty()) {
            return Set.of();
        }
        var sources = new ArrayList<UUID>();
        var targets = new ArrayList<UUID>();
        relationRedirects.forEach(
                (source, target) -> {
                    sources.add(source);
                    targets.add(target);
                });
        return new LinkedHashSet<>(
                jdbcTemplate.queryForList(
                        """
                        UPDATE ai_knowledge_fact f
                        SET relation_type_id = m.target_id, updated_at = CURRENT_TIMESTAMP
                        FROM unnest(CAST(? AS uuid[]), CAST(? AS uuid[])) AS m(source_id, target_id)
                        WHERE f.knowledge_base_id = ? AND f.relation_type_id = m.source_id
                        RETURNING f.id
                        """,
                        UUID.class,
                        uuidArray(sources),
                        uuidArray(targets),
                        knowledgeBaseId));
    }

    /**
     * 步骤 e（删除）：指向已删除关系类型（重定向链无法到达生效项）的事实转为未归类。{@code predicate_text} 保持不变：它是首条断言 {@code raw_predicate}
     * 的规范化写法，即代表写法。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<UUID> unclassifyRelations(Long knowledgeBaseId, Set<UUID> relationTypeIds) {
        if (relationTypeIds.isEmpty()) {
            return Set.of();
        }
        return new LinkedHashSet<>(
                jdbcTemplate.queryForList(
                        """
                        UPDATE ai_knowledge_fact
                        SET relation_type_id = NULL, classification = 'UNCLASSIFIED',
                            updated_at = CURRENT_TIMESTAMP
                        WHERE knowledge_base_id = ? AND relation_type_id = ANY(CAST(? AS uuid[]))
                        RETURNING id
                        """,
                        UUID.class,
                        knowledgeBaseId,
                        uuidArray(relationTypeIds)));
    }

    /** 步骤 f：关联已终结关系候选的未归类事实改为目标关系并置为 CLASSIFIED；反向写法交换主客体，反向写法的字面值事实保持未归类。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<UUID> classifyCandidateFacts(
            Long knowledgeBaseId, List<RelationCandidateTarget> targets) {
        if (targets.isEmpty()) {
            return Set.of();
        }
        return new LinkedHashSet<>(
                jdbcTemplate.queryForList(
                        """
                        UPDATE ai_knowledge_fact f
                        SET relation_type_id = m.target_id, classification = 'CLASSIFIED',
                            relation_candidate_id = NULL,
                            subject_entity_id = CASE WHEN m.swap THEN f.object_entity_id
                                                     ELSE f.subject_entity_id END,
                            object_entity_id = CASE WHEN m.swap THEN f.subject_entity_id
                                                    ELSE f.object_entity_id END,
                            updated_at = CURRENT_TIMESTAMP
                        FROM unnest(CAST(? AS uuid[]), CAST(? AS uuid[]),
                                    CAST(? AS boolean[]), CAST(? AS boolean[]))
                             AS m(source_id, target_id, inverse, swap)
                        WHERE f.knowledge_base_id = ? AND f.classification = 'UNCLASSIFIED'
                          AND f.relation_candidate_id = m.source_id
                          AND NOT (m.inverse AND f.object_kind = 'LITERAL')
                        RETURNING f.id
                        """,
                        UUID.class,
                        uuidArray(targets.stream().map(RelationCandidateTarget::candidateId).toList()),
                        uuidArray(
                                targets.stream().map(RelationCandidateTarget::relationTypeId).toList()),
                        booleanArray(targets.stream().map(RelationCandidateTarget::inverse).toList()),
                        booleanArray(targets.stream().map(RelationCandidateTarget::swap).toList()),
                        knowledgeBaseId));
    }

    /** 步骤 g：不满足当前约束的已归类事实降为未归类（不删除，证据保留）。只检查有限制的关系类型。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<UUID> declassifyViolations(
            Long knowledgeBaseId, List<RelationConstraint> constraints) {
        var changed = new LinkedHashSet<UUID>();
        for (var constraint : constraints) {
            var subjectTypes = uuidArray(constraint.subjectTypeIds());
            var objectTypes = uuidArray(constraint.objectTypeIds());
            changed.addAll(
                    jdbcTemplate.queryForList(
                            """
                            UPDATE ai_knowledge_fact f
                            SET relation_type_id = NULL, classification = 'UNCLASSIFIED',
                                updated_at = CURRENT_TIMESTAMP
                            FROM ai_knowledge_entity s
                            WHERE f.knowledge_base_id = ? AND f.relation_type_id = ?
                              AND s.id = f.subject_entity_id
                              AND ((f.object_kind = 'LITERAL' AND NOT ?)
                                   OR (f.object_kind = 'ENTITY' AND NOT ?)
                                   OR (cardinality(CAST(? AS uuid[])) > 0
                                       AND NOT (s.entity_type_id = ANY(CAST(? AS uuid[]))))
                                   OR (f.object_kind = 'ENTITY'
                                       AND cardinality(CAST(? AS uuid[])) > 0
                                       AND NOT EXISTS (
                                           SELECT 1 FROM ai_knowledge_entity o
                                           WHERE o.id = f.object_entity_id
                                             AND o.entity_type_id = ANY(CAST(? AS uuid[])))))
                            RETURNING f.id
                            """,
                            UUID.class,
                            knowledgeBaseId,
                            constraint.relationTypeId(),
                            constraint.allowsLiteralObject(),
                            constraint.allowsEntityObject(),
                            subjectTypes,
                            subjectTypes,
                            objectTypes,
                            objectTypes));
        }
        return changed;
    }

    /**
     * 步骤 h：对称关系的实体客体事实按实体 ID 字符串字典序排序（与 {@code FactRelationNormalizer.shouldOrderSymmetric} 一致，{@code
     * COLLATE "C"} 与 Java {@code String.compareTo} 对小写十六进制 UUID 结果相同）。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<UUID> orderSymmetricFacts(Long knowledgeBaseId, Set<UUID> symmetricRelationIds) {
        if (symmetricRelationIds.isEmpty()) {
            return Set.of();
        }
        return new LinkedHashSet<>(
                jdbcTemplate.queryForList(
                        """
                        UPDATE ai_knowledge_fact f
                        SET subject_entity_id = f.object_entity_id,
                            object_entity_id = f.subject_entity_id,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE f.knowledge_base_id = ?
                          AND f.relation_type_id = ANY(CAST(? AS uuid[]))
                          AND f.object_kind = 'ENTITY'
                          AND CAST(f.subject_entity_id AS text) COLLATE "C"
                              > CAST(f.object_entity_id AS text) COLLATE "C"
                        RETURNING f.id
                        """,
                        UUID.class,
                        knowledgeBaseId,
                        uuidArray(symmetricRelationIds)));
    }

    /**
     * 步骤 i：按 {@link #factKey} 重算受影响事实的键。新键已被其他事实占用时合并：断言迁移到幸存者（同一证据已在幸存者一侧的保留幸存者一侧），{@code confidence}
     * 取较大值，删除败者。临时键做法同 {@link #convergeEntityKeys}。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public FactKeyConvergence convergeFactKeys(Long knowledgeBaseId, Set<UUID> factIds) {
        if (factIds.isEmpty()) {
            return new FactKeyConvergence(0, Set.of());
        }
        var changed =
                jdbcTemplate
                        .query(
                                """
                                SELECT id, subject_entity_id, relation_type_id, predicate_text,
                                       object_kind, object_entity_id, object_literal, fact_key
                                FROM ai_knowledge_fact
                                WHERE knowledge_base_id = ? AND id = ANY(CAST(? AS uuid[]))
                                ORDER BY created_at, id
                                """,
                                (rs, rowNum) -> {
                                    var objectKind = rs.getString(5);
                                    var objectRef =
                                            "ENTITY".equals(objectKind)
                                                    ? rs.getObject(6, UUID.class).toString()
                                                    : normalize(rs.getString(7));
                                    return new KeyedRow(
                                            rs.getObject(1, UUID.class),
                                            factKey(
                                                    rs.getObject(2, UUID.class),
                                                    rs.getObject(3, UUID.class),
                                                    rs.getString(4),
                                                    objectKind,
                                                    objectRef),
                                            rs.getString(8));
                                },
                                knowledgeBaseId,
                                uuidArray(factIds))
                        .stream()
                        .filter(row -> !row.newKey().equals(row.currentKey()))
                        .toList();
        for (var row : changed) {
            jdbcTemplate.update(
                    "UPDATE ai_knowledge_fact SET fact_key = 'rekey:' || CAST(id AS text) WHERE id = ?",
                    row.id());
        }
        var merged = new LinkedHashSet<UUID>();
        for (var row : changed) {
            var holder =
                    jdbcTemplate.queryForList(
                            """
                            SELECT id FROM ai_knowledge_fact
                            WHERE knowledge_base_id = ? AND fact_key = ? AND id <> ?
                            """,
                            UUID.class,
                            knowledgeBaseId,
                            row.newKey(),
                            row.id());
            if (holder.isEmpty()) {
                jdbcTemplate.update(
                        "UPDATE ai_knowledge_fact SET fact_key = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        row.newKey(),
                        row.id());
            } else {
                mergeFact(knowledgeBaseId, row.id(), holder.getFirst());
                merged.add(row.id());
            }
        }
        return new FactKeyConvergence(changed.size(), merged);
    }

    private void mergeFact(Long knowledgeBaseId, UUID loserId, UUID survivorId) {
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_fact_evidence assertion
                SET fact_id = ?
                WHERE assertion.knowledge_base_id = ? AND assertion.fact_id = ?
                  AND NOT EXISTS (
                      SELECT 1 FROM ai_knowledge_fact_evidence kept
                      WHERE kept.fact_id = ? AND kept.evidence_id = assertion.evidence_id)
                """,
                survivorId,
                knowledgeBaseId,
                loserId,
                survivorId);
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_fact survivor
                SET confidence = GREATEST(survivor.confidence, loser.confidence),
                    relation_candidate_id = COALESCE(
                        survivor.relation_candidate_id, loser.relation_candidate_id),
                    updated_at = CURRENT_TIMESTAMP
                FROM ai_knowledge_fact loser
                WHERE survivor.id = ? AND loser.id = ?
                """,
                survivorId,
                loserId);
        // 剩余的同证据断言随败者级联删除
        jdbcTemplate.update(
                "DELETE FROM ai_knowledge_fact WHERE id = ? AND knowledge_base_id = ?",
                loserId,
                knowledgeBaseId);
    }

    /** 引用给定实体、实体类型或关系类型的已归类实体客体事实（重投影范围：类型被改写的实体、重命名或变更的项）。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<UUID> classifiedFactIdsReferencing(
            Long knowledgeBaseId,
            Set<UUID> entityIds,
            Set<UUID> entityTypeIds,
            Set<UUID> relationTypeIds) {
        if (entityIds.isEmpty() && entityTypeIds.isEmpty() && relationTypeIds.isEmpty()) {
            return Set.of();
        }
        var entities = uuidArray(entityIds);
        var entityTypes = uuidArray(entityTypeIds);
        return new LinkedHashSet<>(
                jdbcTemplate.queryForList(
                        """
                        SELECT f.id
                        FROM ai_knowledge_fact f
                        JOIN ai_knowledge_entity s ON s.id = f.subject_entity_id
                        JOIN ai_knowledge_entity o ON o.id = f.object_entity_id
                        WHERE f.knowledge_base_id = ? AND f.classification = 'CLASSIFIED'
                          AND f.object_kind = 'ENTITY'
                          AND (f.subject_entity_id = ANY(CAST(? AS uuid[]))
                               OR f.object_entity_id = ANY(CAST(? AS uuid[]))
                               OR s.entity_type_id = ANY(CAST(? AS uuid[]))
                               OR o.entity_type_id = ANY(CAST(? AS uuid[]))
                               OR f.relation_type_id = ANY(CAST(? AS uuid[])))
                        ORDER BY f.id
                        """,
                        UUID.class,
                        knowledgeBaseId,
                        entities,
                        entities,
                        entityTypes,
                        entityTypes,
                        uuidArray(relationTypeIds)));
    }

    /**
     * 步骤 j：为受影响事实（含已删除的败者）写 FACT_UPSERT outbox，推进投影水位并标记 PGVECTOR / NEO4J checkpoint，与 {@link #setChunkEnabled}
     * 同一机制；败者与降为未归类的事实由投影侧按"当前投影为空"删除。
     *
     * @return 新水位；没有受影响事实时返回 0 且不推进水位
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public long enqueueFactProjection(Long knowledgeBaseId, Set<UUID> factIds, UUID backfillId) {
        if (factIds.isEmpty()) {
            return 0;
        }
        var watermark = incrementProjectionWatermark(knowledgeBaseId);
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_graph_outbox
                    (event_key, knowledge_base_id, aggregate_type, aggregate_id, run_id,
                     projection_watermark, event_type)
                SELECT 'fact:' || CAST(ids.fact_id AS text) || ':backfill:' || CAST(? AS text)
                           || ':w' || CAST(? AS text),
                       ?, 'FACT', ids.fact_id, NULL, ?, 'FACT_UPSERT'
                FROM unnest(CAST(? AS uuid[])) AS ids(fact_id)
                ON CONFLICT (event_key) DO NOTHING
                """,
                backfillId,
                watermark,
                knowledgeBaseId,
                watermark,
                uuidArray(factIds));
        markProjectionDesired(knowledgeBaseId, "PGVECTOR", watermark);
        refreshVectorCheckpoint(knowledgeBaseId, watermark);
        markProjectionDesired(knowledgeBaseId, "NEO4J", watermark);
        refreshGraphCheckpoint(knowledgeBaseId);
        return watermark;
    }

    public Optional<GraphProjectionStatus> graphProjectionStatus(UUID knowledgeBaseId) {
        return projectionStatus(knowledgeBaseId, "NEO4J");
    }

    /** 按投影类型（仅 NEO4J / PGVECTOR）读取知识库投影 checkpoint 状态。 */
    public Optional<GraphProjectionStatus> projectionStatus(
            UUID knowledgeBaseId, String projectionKind) {
        if (!"NEO4J".equals(projectionKind) && !"PGVECTOR".equals(projectionKind)) {
            throw new IllegalArgumentException("不支持的投影类型: " + projectionKind);
        }
        return jdbcTemplate
                .query(
                        """
                        SELECT base.stable_id, base.projection_watermark,
                               COALESCE(checkpoint.desired_watermark, base.projection_watermark),
                               COALESCE(checkpoint.applied_watermark, 0),
                               COALESCE(checkpoint.status, 'NOT_INITIALIZED'),
                               checkpoint.rebuild_request_key, checkpoint.error_message,
                               checkpoint.updated_at
                        FROM ai_knowledge_base base
                        LEFT JOIN ai_knowledge_projection_checkpoint checkpoint
                          ON checkpoint.knowledge_base_id = base.id
                         AND checkpoint.projection_kind = '%s'
                        WHERE base.stable_id = ? AND base.deleted = false
                        """
                                .formatted(projectionKind),
                        (rs, rowNum) -> {
                            var baseWatermark = rs.getLong(2);
                            var desiredWatermark = rs.getLong(3);
                            var appliedWatermark = rs.getLong(4);
                            var status = rs.getString(5);
                            return new GraphProjectionStatus(
                                    rs.getObject(1, UUID.class),
                                    baseWatermark,
                                    desiredWatermark,
                                    appliedWatermark,
                                    status,
                                    rs.getString(6),
                                    rs.getString(7),
                                    rs.getObject(8, LocalDateTime.class),
                                    "READY".equals(status)
                                            && desiredWatermark == appliedWatermark
                                            && desiredWatermark == baseWatermark);
                        },
                        knowledgeBaseId)
                .stream()
                .findFirst();
    }

    public boolean isProjectionReady(UUID knowledgeBaseId, String projectionKind) {
        return Boolean.TRUE.equals(
                jdbcTemplate.queryForObject(
                        """
                        SELECT checkpoint.status = 'READY'
                           AND checkpoint.desired_watermark = checkpoint.applied_watermark
                           AND checkpoint.desired_watermark = base.projection_watermark
                        FROM ai_knowledge_projection_checkpoint checkpoint
                        JOIN ai_knowledge_base base
                          ON base.id = checkpoint.knowledge_base_id AND base.deleted = false
                        WHERE base.stable_id = ? AND checkpoint.projection_kind = ?
                        """,
                        Boolean.class,
                        knowledgeBaseId,
                        projectionKind));
    }

    public ProjectionSnapshot projectionSnapshot(UUID knowledgeBaseId) {
        return Objects.requireNonNull(
                jdbcTemplate.queryForObject(
                        """
                        SELECT id, stable_id, projection_watermark
                        FROM ai_knowledge_base
                        WHERE stable_id = ? AND deleted = false
                        """,
                        (rs, rowNum) ->
                                new ProjectionSnapshot(
                                        rs.getLong(1), rs.getObject(2, UUID.class), rs.getLong(3)),
                        knowledgeBaseId));
    }

    public ProjectionRebuild beginGraphRebuild(UUID knowledgeBaseId, String requestKey) {
        if (requestKey == null || requestKey.isBlank()) {
            throw new IllegalArgumentException("图投影 rebuild requestKey 不能为空");
        }
        var normalizedRequestKey = requestKey.trim();
        if (normalizedRequestKey.length() > 200) {
            throw new IllegalArgumentException("图投影 rebuild requestKey 不能超过 200 个字符");
        }
        var snapshot = projectionSnapshot(knowledgeBaseId);
        var acquired =
                jdbcTemplate.query(
                        """
                        INSERT INTO ai_knowledge_projection_checkpoint
                            (knowledge_base_id, projection_kind, desired_watermark,
                             applied_watermark, rebuild_request_key, status)
                        VALUES (?, 'NEO4J', ?, 0, ?, 'REBUILDING')
                        ON CONFLICT (knowledge_base_id, projection_kind) DO UPDATE SET
                            desired_watermark = EXCLUDED.desired_watermark,
                            rebuild_request_key = EXCLUDED.rebuild_request_key,
                            status = 'REBUILDING', error_message = NULL,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE ai_knowledge_projection_checkpoint.status <> 'REBUILDING'
                          AND ai_knowledge_projection_checkpoint.desired_watermark
                              <= EXCLUDED.desired_watermark
                          AND NOT (
                              ai_knowledge_projection_checkpoint.status = 'READY'
                              AND ai_knowledge_projection_checkpoint.rebuild_request_key
                                  = EXCLUDED.rebuild_request_key
                              AND ai_knowledge_projection_checkpoint.desired_watermark
                                  = EXCLUDED.desired_watermark
                              AND ai_knowledge_projection_checkpoint.applied_watermark
                                  = EXCLUDED.desired_watermark)
                        RETURNING desired_watermark, applied_watermark, status,
                                  rebuild_request_key
                        """,
                        (rs, rowNum) ->
                                new ProjectionCheckpoint(
                                        rs.getLong(1),
                                        rs.getLong(2),
                                        rs.getString(3),
                                        rs.getString(4)),
                        snapshot.knowledgeBaseId(),
                        snapshot.watermark(),
                        normalizedRequestKey);
        if (!acquired.isEmpty()) {
            return new ProjectionRebuild(snapshot, normalizedRequestKey, true);
        }
        return new ProjectionRebuild(snapshot, normalizedRequestKey, false);
    }

    @Transactional
    public boolean completeGraphRebuild(
            ProjectionRebuild rebuild, boolean projectionSetsMatch, String errorMessage) {
        var snapshot = rebuild.snapshot();
        var owned =
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_projection_checkpoint
                        SET updated_at = updated_at
                        WHERE knowledge_base_id = ? AND projection_kind = 'NEO4J'
                          AND rebuild_request_key = ? AND status = 'REBUILDING'
                          AND desired_watermark = ?
                        """,
                        snapshot.knowledgeBaseId(),
                        rebuild.requestKey(),
                        snapshot.watermark());
        if (owned != 1) {
            return false;
        }
        var currentWatermark =
                Objects.requireNonNull(
                        jdbcTemplate.queryForObject(
                                "SELECT projection_watermark FROM ai_knowledge_base WHERE id = ? FOR UPDATE",
                                Long.class,
                                snapshot.knowledgeBaseId()));
        if (!projectionSetsMatch || currentWatermark != snapshot.watermark()) {
            jdbcTemplate.update(
                    """
                    UPDATE ai_knowledge_projection_checkpoint
                    SET status = 'DEGRADED', error_message = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE knowledge_base_id = ? AND projection_kind = 'NEO4J'
                      AND rebuild_request_key = ? AND status = 'REBUILDING'
                      AND desired_watermark = ?
                    """,
                    truncate(errorMessage == null ? "重建期间知识库水位变化或投影集合不一致" : errorMessage),
                    snapshot.knowledgeBaseId(),
                    rebuild.requestKey(),
                    snapshot.watermark());
            return false;
        }
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_graph_outbox
                SET status = 'DONE', error_message = NULL, updated_at = CURRENT_TIMESTAMP
                WHERE knowledge_base_id = ? AND projection_watermark <= ?
                  AND status <> 'DONE'
                """,
                snapshot.knowledgeBaseId(),
                snapshot.watermark());
        var updated =
                jdbcTemplate.update(
                        """
                        UPDATE ai_knowledge_projection_checkpoint checkpoint
                        SET desired_watermark = ?, applied_watermark = ?, status = 'READY',
                            error_message = NULL, updated_at = CURRENT_TIMESTAMP
                        WHERE checkpoint.knowledge_base_id = ?
                          AND checkpoint.projection_kind = 'NEO4J'
                          AND checkpoint.rebuild_request_key = ?
                          AND checkpoint.status = 'REBUILDING'
                          AND checkpoint.desired_watermark = ?
                          AND NOT EXISTS (
                              SELECT 1 FROM ai_knowledge_graph_outbox outbox
                              WHERE outbox.knowledge_base_id = checkpoint.knowledge_base_id
                                AND outbox.projection_watermark <= ?
                                AND outbox.status <> 'DONE')
                        """,
                        snapshot.watermark(),
                        snapshot.watermark(),
                        snapshot.knowledgeBaseId(),
                        rebuild.requestKey(),
                        snapshot.watermark(),
                        snapshot.watermark());
        return updated == 1;
    }

    public List<OutboxEvent> claimOutbox(int limit) {
        return jdbcTemplate.query(
                """
                UPDATE ai_knowledge_graph_outbox o
                SET status = 'PROCESSING', attempts = attempts + 1, updated_at = CURRENT_TIMESTAMP
                FROM (
                    SELECT event_id FROM ai_knowledge_graph_outbox
                    WHERE status = 'PENDING' AND available_at <= CURRENT_TIMESTAMP
                    ORDER BY created_at
                    FOR UPDATE SKIP LOCKED
                    LIMIT ?
                ) picked
                WHERE o.event_id = picked.event_id
                RETURNING o.event_id, o.aggregate_id, o.event_type, o.knowledge_base_id,
                          o.run_id, o.projection_watermark, o.attempts
                """,
                (rs, rowNum) ->
                        new OutboxEvent(
                                rs.getObject(1, UUID.class),
                                rs.getObject(2, UUID.class),
                                rs.getString(3),
                                rs.getLong(4),
                                rs.getObject(5, UUID.class),
                                rs.getLong(6),
                                rs.getInt(7)),
                limit);
    }

    @Transactional
    public void completeOutbox(OutboxEvent event) {
        jdbcTemplate.update(
                "UPDATE ai_knowledge_graph_outbox SET status = 'DONE', error_message = NULL, updated_at = CURRENT_TIMESTAMP WHERE event_id = ? AND status = 'PROCESSING'",
                event.eventId());
        refreshGraphCheckpoint(event.knowledgeBaseId());
    }

    /** 知识库所有者 ID，用于推送图投影完成通知；知识库已删除时为空。 */
    public Optional<Long> knowledgeBaseOwnerId(Long knowledgeBaseId) {
        return jdbcTemplate
                .query(
                        "SELECT owner_id FROM ai_knowledge_base WHERE id = ? AND deleted = false AND owner_id IS NOT NULL",
                        (rs, rowNum) -> rs.getLong(1),
                        knowledgeBaseId)
                .stream()
                .findFirst();
    }

    @Transactional
    public void failOutbox(OutboxEvent event, String error) {
        var dead = event.attempts() >= 8;
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_graph_outbox
                SET status = ?, error_message = ?,
                    available_at = CURRENT_TIMESTAMP + (? * INTERVAL '1 minute'),
                    updated_at = CURRENT_TIMESTAMP
                WHERE event_id = ? AND status = 'PROCESSING'
                """,
                dead ? "DEAD" : "PENDING",
                truncate(error),
                Math.min(60, 1 << Math.min(event.attempts(), 5)),
                event.eventId());
        refreshGraphCheckpoint(event.knowledgeBaseId());
    }

    void refreshGraphCheckpoint(Long knowledgeBaseId) {
        var counts =
                jdbcTemplate.queryForObject(
                        """
                        SELECT COUNT(*) FILTER (WHERE outbox.status <> 'DONE') AS unfinished,
                               COUNT(*) FILTER (WHERE outbox.status = 'DEAD') AS dead
                        FROM ai_knowledge_projection_checkpoint checkpoint
                        LEFT JOIN ai_knowledge_graph_outbox outbox
                          ON outbox.knowledge_base_id = checkpoint.knowledge_base_id
                         AND outbox.projection_watermark > checkpoint.applied_watermark
                         AND outbox.projection_watermark <= checkpoint.desired_watermark
                        WHERE checkpoint.knowledge_base_id = ?
                          AND checkpoint.projection_kind = 'NEO4J'
                        """,
                        (rs, rowNum) -> new ProjectionEventCounts(rs.getLong(1), rs.getLong(2)),
                        knowledgeBaseId);
        if (counts == null) {
            return;
        }
        var ready = counts.unfinished() == 0 && counts.dead() == 0;
        jdbcTemplate.update(
                """
                UPDATE ai_knowledge_projection_checkpoint
                SET applied_watermark = CASE WHEN ? THEN desired_watermark ELSE applied_watermark END,
                    status = CASE WHEN ? THEN 'READY' ELSE 'DEGRADED' END,
                    error_message = CASE WHEN ? THEN NULL
                                         WHEN ? > 0 THEN '存在 DEAD 图投影事件'
                                         ELSE '图投影事件尚未完成' END,
                    updated_at = CURRENT_TIMESTAMP
                WHERE knowledge_base_id = ? AND projection_kind = 'NEO4J'
                """,
                ready,
                ready,
                ready,
                counts.dead(),
                knowledgeBaseId);
    }

    private FactProjection mapFactProjection(ResultSet rs) throws SQLException {
        return new FactProjection(
                rs.getObject(1, UUID.class),
                rs.getString(2),
                rs.getObject(3, UUID.class),
                rs.getString(4),
                rs.getObject(18, UUID.class),
                rs.getString(19),
                rs.getDouble(5),
                new ProjectedEntity(
                        rs.getObject(6, UUID.class),
                        rs.getString(7),
                        rs.getObject(20, UUID.class),
                        rs.getString(8),
                        rs.getString(21),
                        rs.getString(9)),
                new ProjectedEntity(
                        rs.getObject(10, UUID.class),
                        rs.getString(11),
                        rs.getObject(22, UUID.class),
                        rs.getString(12),
                        rs.getString(23),
                        rs.getString(13)),
                uuidSet(rs.getArray(14)),
                stringSet(rs.getArray(15)),
                stringSet(rs.getArray(16)),
                uuidSet(rs.getArray(17)));
    }

    private Set<UUID> uuidSet(java.sql.Array array) throws SQLException {
        var values = new LinkedHashSet<UUID>();
        if (array != null) {
            for (var value : (Object[]) array.getArray()) {
                if (value != null) {
                    values.add(
                            value instanceof UUID uuid ? uuid : UUID.fromString(value.toString()));
                }
            }
        }
        return Set.copyOf(values);
    }

    private Set<String> stringSet(java.sql.Array array) throws SQLException {
        var values = new LinkedHashSet<String>();
        if (array != null) {
            for (var value : (Object[]) array.getArray()) {
                if (value != null) {
                    values.add(value.toString());
                }
            }
        }
        return Set.copyOf(values);
    }

    public void upsertEntityEmbedding(
            UUID entityId, Long knowledgeBaseId, UUID runId, String modelId, float[] embedding) {
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_entity_embedding
                    (entity_id, knowledge_base_id, source_run_id, model_id, embedding)
                VALUES (?, ?, ?, ?, CAST(? AS vector))
                ON CONFLICT (entity_id, model_id) DO UPDATE SET
                    source_run_id = EXCLUDED.source_run_id,
                    embedding = EXCLUDED.embedding,
                    updated_at = CURRENT_TIMESTAMP
                """,
                entityId,
                knowledgeBaseId,
                runId,
                modelId,
                vector(embedding));
    }

    public void addAlias(
            Long knowledgeBaseId,
            UUID entityId,
            UUID runId,
            String normalizedAlias,
            double confidence) {
        jdbcTemplate.update(
                """
                INSERT INTO ai_knowledge_entity_alias
                    (knowledge_base_id, entity_id, normalized_alias, confidence, source_run_id)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (knowledge_base_id, normalized_alias, entity_id) DO UPDATE SET
                    confidence = GREATEST(ai_knowledge_entity_alias.confidence, EXCLUDED.confidence)
                """,
                knowledgeBaseId,
                entityId,
                normalizedAlias,
                confidence,
                runId);
    }

    public static String normalize(String value) {
        return value == null
                ? ""
                : value.trim().toLowerCase(java.util.Locale.ROOT).replaceAll("\\s+", " ");
    }

    public static String sha256(String value) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException failure) {
            throw new IllegalStateException("运行环境缺少 SHA-256", failure);
        }
    }

    private Integer number(Object value) {
        return value instanceof Number number ? number.intValue() : null;
    }

    private String textArray(Iterable<String> values) {
        var items = new ArrayList<String>();
        values.forEach(value -> items.add(value.replace("\\", "\\\\").replace("\"", "\\\"")));
        if (items.isEmpty()) {
            return "{}";
        }
        return "{\"" + String.join("\",\"", items) + "\"}";
    }

    private String uuidArray(Iterable<UUID> values) {
        var items = new ArrayList<String>();
        values.forEach(value -> items.add(value.toString()));
        return "{" + String.join(",", items) + "}";
    }

    private String booleanArray(Iterable<Boolean> values) {
        var items = new ArrayList<String>();
        values.forEach(value -> items.add(Boolean.toString(value)));
        return "{" + String.join(",", items) + "}";
    }

    private String vector(float[] values) {
        var builder = new StringBuilder("[");
        for (var index = 0; index < values.length; index++) {
            if (index > 0) {
                builder.append(',');
            }
            builder.append(values[index]);
        }
        return builder.append(']').toString();
    }

    private String truncate(String value) {
        return value == null || value.length() <= 2000 ? value : value.substring(0, 2000);
    }

    private record RunSource(
            Long ownerId, Long uploadedBy, String tenantId, UUID activeRunId, long ingestFence) {}

    private record StoredRun(
            UUID runId,
            long runNo,
            Long knowledgeBaseId,
            Long documentId,
            Long payerUserId,
            String tenantId,
            UUID expectedActiveRunId,
            long fencingToken,
            String status,
            String extractionSystemPrompt,
            String extractionPromptDigest,
            int extractionPromptVersion,
            String extractionUserPrompt,
            String extractionUserPromptDigest,
            int extractionUserPromptVersion,
            String extractionOutputContractVersion,
            String extractionModelId,
            String entityResolutionSystemPrompt,
            String entityResolutionPromptDigest,
            int entityResolutionPromptVersion,
            String entityResolutionUserPrompt,
            String entityResolutionUserPromptDigest,
            int entityResolutionUserPromptVersion,
            String entityResolutionOutputContractVersion,
            String entityResolutionModelId,
            UUID ontologyVersionId,
            String ontologyNormalizationSystemPrompt,
            String ontologyNormalizationPromptDigest,
            int ontologyNormalizationPromptVersion,
            String ontologyNormalizationUserPrompt,
            String ontologyNormalizationUserPromptDigest,
            int ontologyNormalizationUserPromptVersion,
            String ontologyNormalizationOutputContractVersion) {
        RunContext context(ExtractionContract contract) {
            return context(expectedActiveRunId, fencingToken, status, contract);
        }

        RunContext context(
                UUID expectedActiveRun,
                long fence,
                String currentStatus,
                ExtractionContract contract) {
            return new RunContext(
                    runId,
                    runNo,
                    knowledgeBaseId,
                    documentId,
                    new BillingContext(tenantId, runId, payerUserId),
                    expectedActiveRun,
                    fence,
                    currentStatus,
                    extractionSystemPrompt,
                    extractionPromptDigest,
                    extractionPromptVersion,
                    extractionUserPrompt,
                    extractionUserPromptDigest,
                    extractionUserPromptVersion,
                    extractionOutputContractVersion,
                    extractionModelId,
                    entityResolutionSystemPrompt,
                    entityResolutionPromptDigest,
                    entityResolutionPromptVersion,
                    entityResolutionUserPrompt,
                    entityResolutionUserPromptDigest,
                    entityResolutionUserPromptVersion,
                    entityResolutionOutputContractVersion,
                    entityResolutionModelId,
                    ontologyNormalizationSystemPrompt,
                    ontologyNormalizationPromptDigest,
                    ontologyNormalizationPromptVersion,
                    ontologyNormalizationUserPrompt,
                    ontologyNormalizationUserPromptDigest,
                    ontologyNormalizationUserPromptVersion,
                    ontologyNormalizationOutputContractVersion,
                    contract.ontology(),
                    contract);
        }
    }

    private record PublishState(UUID activeRunId, long ingestFence) {}

    private record RevokedSource(Long knowledgeBaseId, UUID activeRunId) {}

    /**
     * 入库代际上下文。
     *
     * <p>{@code ontology} 是 run 冻结的本体快照，{@code extractionContract}
     * 由同一快照构建；块抽取、候选归一与实例写入只使用二者，不读取当前版本。 向量重建构造的上下文不做抽取，本体相关字段为 null，抽取时拒绝执行。
     *
     * @param ontology run 冻结的本体快照
     * @param extractionContract 由 {@code ontology} 构建的抽取契约
     */
    public record RunContext(
            UUID runId,
            long runNo,
            Long knowledgeBaseId,
            Long documentId,
            BillingContext billing,
            UUID expectedActiveRunId,
            long fencingToken,
            String status,
            String extractionSystemPrompt,
            String extractionPromptDigest,
            int extractionPromptVersion,
            String extractionUserPrompt,
            String extractionUserPromptDigest,
            int extractionUserPromptVersion,
            String extractionOutputContractVersion,
            String extractionModelId,
            String entityResolutionSystemPrompt,
            String entityResolutionPromptDigest,
            int entityResolutionPromptVersion,
            String entityResolutionUserPrompt,
            String entityResolutionUserPromptDigest,
            int entityResolutionUserPromptVersion,
            String entityResolutionOutputContractVersion,
            String entityResolutionModelId,
            String ontologyNormalizationSystemPrompt,
            String ontologyNormalizationPromptDigest,
            int ontologyNormalizationPromptVersion,
            String ontologyNormalizationUserPrompt,
            String ontologyNormalizationUserPromptDigest,
            int ontologyNormalizationUserPromptVersion,
            String ontologyNormalizationOutputContractVersion,
            OntologySnapshot ontology,
            ExtractionContract extractionContract) {

        public RunContext {
            if (extractionContract != null && extractionContract.ontology() != ontology) {
                throw new IllegalArgumentException("抽取契约必须由 run 冻结的本体快照构建");
            }
        }
    }

    /** 文档分块只读视图。 */
    public record DocumentChunkView(
            UUID id,
            int chunkIndex,
            String content,
            int tokenCount,
            String sectionPath,
            Integer pageNo,
            boolean enabled) {}

    public record StoredChunk(
            UUID stableId,
            int index,
            String content,
            String contentHash,
            int tokenCount,
            Map<String, Object> metadata) {}

    /** 消歧候选；{@code typeCode} 仅用于大模型判定与日志，比较类型一律用 {@code typeId}。 */
    public record EntityCandidate(
            UUID id, String name, UUID typeId, String typeCode, String description) {}

    /**
     * 事实的关系归类与断言写法。
     *
     * @param relationTypeId 已归类时为 run 冻结快照中的生效关系类型 ID；未归类为 null
     * @param relationCandidateId 未归类事实关联的 OBSERVING 关系候选，可为 null
     * @param rawPredicate 模型给出的 predicate，写入断言 {@code raw_predicate}
     * @param supportCandidateIds 本条断言支持的 OBSERVING 候选（类型候选与关系候选），写入候选支持行
     */
    public record FactRelation(
            UUID relationTypeId,
            UUID relationCandidateId,
            String rawPredicate,
            Set<UUID> supportCandidateIds) {

        public FactRelation {
            rawPredicate = Objects.requireNonNull(rawPredicate, "rawPredicate 不能为空").trim();
            if (relationTypeId != null && relationCandidateId != null) {
                throw new IllegalArgumentException("已归类事实不关联关系候选");
            }
            supportCandidateIds =
                    supportCandidateIds == null ? Set.of() : Set.copyOf(supportCandidateIds);
        }

        /** 规范化后的代表写法：未归类事实的去重键与展示值。 */
        public String predicateText() {
            return normalize(rawPredicate);
        }

        public String classification() {
            return relationTypeId != null ? "CLASSIFIED" : "UNCLASSIFIED";
        }
    }

    /** 带余弦距离的消歧候选；仅名称命中、无向量的候选距离为 2.0。 */
    public record ScoredEntityCandidate(EntityCandidate candidate, double distance) {}

    public record FactAssertion(
            java.time.Instant validAt,
            java.time.Instant invalidAt,
            Map<String, Object> attributes) {

        public FactAssertion {
            if (validAt != null && invalidAt != null && !validAt.isBefore(invalidAt)) {
                throw new IllegalArgumentException("validAt 必须早于 invalidAt");
            }
            attributes = attributes == null ? Map.of() : Map.copyOf(attributes);
        }
    }

    public record PersistedFact(UUID factId, UUID evidenceId, String factKey) {}

    public record PublishReceipt(int chunkCount, int factCount, long projectionWatermark) {}

    public record SearchCandidate(UUID chunkId, String content, double score) {}

    public record GraphCandidate(UUID chunkId, String content, UUID factId, UUID evidenceId) {}

    /** 投影端实体：{@code type} 为类型编码，{@code typeName} 为类型显示名。 */
    public record ProjectedEntity(
            UUID id, String name, UUID typeId, String type, String typeName, String description) {}

    /** 已归类事实的投影：{@code predicate} 为关系类型显示名，{@code relationCode} 为关系类型编码。 */
    public record FactProjection(
            UUID factId,
            String factKey,
            UUID knowledgeBaseId,
            String predicate,
            UUID relationTypeId,
            String relationCode,
            double confidence,
            ProjectedEntity subject,
            ProjectedEntity object,
            Set<UUID> evidenceIds,
            Set<String> sourceTypes,
            Set<String> sourceKeys,
            Set<UUID> documentIds) {}

    public record GraphProjectionStatus(
            UUID knowledgeBaseId,
            long baseWatermark,
            long desiredWatermark,
            long appliedWatermark,
            String status,
            String rebuildRequestKey,
            String errorMessage,
            LocalDateTime updatedAt,
            boolean ready) {}

    public record ProjectionSnapshot(Long knowledgeBaseId, UUID stableId, long watermark) {}

    public record ProjectionRebuild(
            ProjectionSnapshot snapshot, String requestKey, boolean execute) {}

    private record ProjectionCheckpoint(
            long desiredWatermark, long appliedWatermark, String status, String requestKey) {}

    private record ProjectionEventCounts(long unfinished, long dead) {}

    public record OutboxEvent(
            UUID eventId,
            UUID aggregateId,
            String eventType,
            Long knowledgeBaseId,
            UUID runId,
            long projectionWatermark,
            int attempts) {}
}
