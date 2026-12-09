package com.xuejiai.aaf.framework.engine.knowledge.pipeline;

import java.io.InputStream;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicReference;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.enums.knowledge.DocumentStatusEnum;
import com.xuejiai.aaf.framework.engine.knowledge.KnowledgeVectorService;
import com.xuejiai.aaf.framework.engine.knowledge.chunker.AutoChunkStrategySelector;
import com.xuejiai.aaf.framework.engine.knowledge.chunker.ChunkConfig;
import com.xuejiai.aaf.framework.engine.knowledge.chunker.SectionAwareChunker;
import com.xuejiai.aaf.framework.engine.knowledge.chunker.SectionOutlineBuilder;
import com.xuejiai.aaf.framework.engine.knowledge.embedding.EmbeddingProperties;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ChunkFacts;
import com.xuejiai.aaf.framework.engine.knowledge.graph.EntityExtractionPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.graph.EntityExtractionService;
import com.xuejiai.aaf.framework.engine.knowledge.graph.EntityResolutionPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractedTriple;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractionContract;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ImporterFactory;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelStructure;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyRegistrationPort;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore;
import com.xuejiai.aaf.framework.engine.knowledge.summary.KnowledgeDocumentSummaryService;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.FocusExtractionContextAssembler;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.FocusExtractionContextAssembler.FocusContext;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeIngestConfigurationService;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.RunContext;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.StoredChunk;
import com.xuejiai.aaf.framework.engine.meta.runtime.NonRetryableTaskException;
import com.xuejiai.aaf.framework.engine.meta.runtime.TaskExecutionInProgressException;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.framework.security.PermissionExecutionContextHolder;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/** NexusKB 代际入库管道：新代际成功前不改变线上当前代际。 */
@Slf4j
@Service
@RequiredArgsConstructor
public class KnowledgePipelineService {

    /** v3：分块前规范化空白并合并 PDF 折行；v2：先按章节大纲分块，块携带章节路径与页码，向量化输入拼接章节路径。 */
    private static final String PARSER_VERSION = "v3";

    /** 实体键与事实键的公式版本，与 {@code TrustedKnowledgeStore.NORMALIZATION_VERSION} 同步。 */
    private static final String NORMALIZATION_VERSION = "v2";

    private static final int EXTRACTION_CONTEXT_BUDGET = 12_000;
    private static final int MAX_ERROR_LENGTH = 2_000;

    /** 无导入器的文件类型的固定失败原因（不可重试）。 */
    public static final String UNSUPPORTED_FILE_TYPE_ERROR = "暂不支持解析该文件类型";

    private final ImporterFactory importerFactory;
    private final SectionOutlineBuilder outlineBuilder;
    private final SectionAwareChunker sectionChunker;
    private final AutoChunkStrategySelector strategySelector;
    private final TrustedKnowledgeStore truthStore;
    private final KnowledgeVectorService vectorService;
    private final FocusExtractionContextAssembler contextAssembler;
    private final KnowledgeIngestConfigurationService configurationService;
    private final OntologyStore ontologyStore;
    private final OntologyRegistrationPort ontologyRegistrationPort;
    private final EntityExtractionService extractionService;
    private final KnowledgeDocumentStatusPort documentStatusPort;
    private final KnowledgeSourceVersionPort sourceVersionPort;
    private final EmbeddingProperties embeddingProperties;
    private final KnowledgeDocumentSummaryService documentSummaryService;

    private final ConcurrentHashMap<Long, PipelineProgress> progressMap = new ConcurrentHashMap<>();

    /** 单个文档同时抽取事实的块数；受模型供应商限频约束，限频时由计量器自动延时重试。 */
    @Value("${aaf.knowledge.extraction-concurrency:4}")
    private int extractionConcurrency;

    /** 原入口：按文件名选导入器后委托 {@link #processImported}；无导入器时以固定原因不可重试失败。 */
    public PipelineResult process(
            Long knowledgeBaseId,
            Long documentId,
            InputStream input,
            String filename,
            Runnable executionGuard) {
        return processImported(
                knowledgeBaseId,
                documentId,
                filename,
                () ->
                        importerFactory
                                .getImporter(filename)
                                .orElseThrow(
                                        () ->
                                                new NonRetryableTaskException(
                                                        UNSUPPORTED_FILE_TYPE_ERROR))
                                .importDocument(input, filename),
                executionGuard);
    }

    /**
     * 已有导入步骤的入口：派生文档由来源提供者生成导入结果后走同一条代际入库流程。
     *
     * <p>导入在文档置为处理中之后执行，导入失败与其余步骤失败同样判文档失败；{@code title} 用于来源版本冻结与分块元数据。
     */
    public PipelineResult processImported(
            Long knowledgeBaseId,
            Long documentId,
            String title,
            ImportSource source,
            Runnable executionGuard) {
        var startTime = Instant.now();
        RunContext run = null;
        try {
            executionGuard.run();
            updateDocumentStatus(documentId, DocumentStatusEnum.PROCESSING.getCode(), 0, null);
            updateProgress(documentId, PipelineStep.IMPORT, 0, startTime);
            var importResult = source.load();
            executionGuard.run();
            var fullText =
                    String.join(
                            "\n",
                            importResult.sections().stream()
                                    .map(section -> section.content())
                                    .toList());
            var contentHash = TrustedKnowledgeStore.sha256(fullText);
            var sourceVersion = sourceVersionPort.freeze(documentId, title, fullText, contentHash);

            updateProgress(documentId, PipelineStep.CHUNK, 1, startTime);
            var structure = importResult.structure();
            var chunkConfig = effectiveChunkConfig(knowledgeBaseId, structure);
            var chunkDigest = TrustedKnowledgeStore.sha256(chunkConfig.toString());
            var configuration = configurationService.resolve();
            // 结构化文档先登记所需本体片段，再只读一次快照：同一份快照既计入 fingerprint 又交给 beginRun 冻结，
            // 两次读取之间提交的新版本不会造成二者不一致；登记冲突以不可重试异常失败
            if (structure != null && structure.ontology() != null) {
                ontologyRegistrationPort.ensure(knowledgeBaseId, structure.ontology());
            }
            var ontology = ontologyStore.currentSnapshot(knowledgeBaseId);
            var contract = ExtractionContract.forOntology(ontology);
            var fingerprintParts =
                    new ArrayList<String>(
                            Arrays.asList(
                                    contentHash,
                                    sourceVersion.checksum(),
                                    PARSER_VERSION,
                                    chunkDigest,
                                    configuration.extractionPromptPairDigest(),
                                    configuration.extractionOutputContractVersion(),
                                    contract.instructionsDigest(),
                                    configuration.extractionModelId(),
                                    configuration.entityResolutionPromptPairDigest(),
                                    configuration.entityResolutionOutputContractVersion(),
                                    EntityResolutionPrompt.STRUCTURED_OUTPUT_FORMAT_VERSION,
                                    TrustedKnowledgeStore.sha256(
                                            EntityResolutionPrompt.OUTPUT_INSTRUCTIONS),
                                    configuration.entityResolutionModelId(),
                                    NORMALIZATION_VERSION,
                                    embeddingProperties.model(),
                                    ontology.digest(),
                                    contract.schemaDigest(),
                                    configuration.ontologyNormalizationPromptPairDigest(),
                                    configuration.ontologyNormalizationOutputContractVersion(),
                                    configuration.ontologyNormalizationConfigDigest()));
            // 只对结构化文档追加导入器版本，文本文档 fingerprint 不变
            if (structure != null) {
                fingerprintParts.add(structure.importerVersion());
            }
            var fingerprint = TrustedKnowledgeStore.sha256(String.join("|", fingerprintParts));
            run =
                    truthStore.beginRun(
                            knowledgeBaseId,
                            documentId,
                            sourceVersion.documentVersionId(),
                            contentHash,
                            fingerprint,
                            PARSER_VERSION,
                            chunkDigest,
                            configuration,
                            ontology,
                            contract,
                            embeddingProperties.model());
            if ("READY".equals(run.status()) || "PUBLISHED".equals(run.status())) {
                var receipt = truthStore.publish(run);
                documentSummaryService.summarize(run, true);
                progressMap.remove(documentId);
                return new PipelineResult(
                        true,
                        documentId,
                        receipt.chunkCount(),
                        receipt.factCount(),
                        System.currentTimeMillis() - startTime.toEpochMilli(),
                        null);
            }

            var chunks =
                    sectionChunker.chunk(
                            outlineBuilder.build(importResult.sections()),
                            chunkConfig,
                            Map.of(
                                    "knowledge_base_id",
                                    knowledgeBaseId,
                                    "document_id",
                                    documentId,
                                    "filename",
                                    title));
            executionGuard.run();

            updateProgress(documentId, PipelineStep.STORE, 2, startTime);
            var storedChunks = truthStore.storeChunks(run, chunks);
            executionGuard.run();

            updateProgress(documentId, PipelineStep.EMBED, 3, startTime);
            vectorService.store(run, storedChunks);
            executionGuard.run();

            updateProgress(documentId, PipelineStep.EXTRACT_FACTS, 4, startTime);
            if (structure != null) {
                persistStructuredFacts(run, storedChunks, structure, executionGuard);
            } else {
                persistExtractedFacts(run, storedChunks, documentId, executionGuard);
            }
            executionGuard.run();

            updateProgress(documentId, PipelineStep.PUBLISH, 5, startTime);
            truthStore.markReady(run);
            var receipt = truthStore.publish(run);
            documentSummaryService.summarize(run, false);
            progressMap.remove(documentId);
            return new PipelineResult(
                    true,
                    documentId,
                    receipt.chunkCount(),
                    receipt.factCount(),
                    System.currentTimeMillis() - startTime.toEpochMilli(),
                    null);
        } catch (TaskExecutionInProgressException inProgress) {
            throw inProgress;
        } catch (Exception failure) {
            ensureCurrentOrDefer(executionGuard, failure);
            var errorMessage = truncate(failure.getMessage());
            if (run != null) {
                truthStore.failRun(run, errorMessage);
            } else {
                updateDocumentStatus(
                        documentId, DocumentStatusEnum.FAILED.getCode(), 0, errorMessage);
            }
            updateProgressError(documentId, errorMessage, startTime);
            log.error(
                    "知识库代际入库失败，documentId={}, runId={}",
                    documentId,
                    run == null ? null : run.runId(),
                    failure);
            if (failure instanceof NonRetryableTaskException nonRetryable) {
                throw nonRetryable;
            }
            return new PipelineResult(
                    false,
                    documentId,
                    0,
                    0,
                    System.currentTimeMillis() - startTime.toEpochMilli(),
                    errorMessage);
        }
    }

    public void revokeDocument(Long documentId) {
        truthStore.revokeDocument(documentId);
    }

    public Optional<PipelineProgress> getProgress(Long documentId) {
        return Optional.ofNullable(progressMap.get(documentId));
    }

    /**
     * 选择分块配置。结构化文档的块大小不小于 {@link ModelStructure#MAX_SECTION_CHARACTERS}，使导入器的每一节落在同一分块内、证据句不跨块；
     * 策略与重叠沿用知识库配置。
     */
    private ChunkConfig effectiveChunkConfig(Long knowledgeBaseId, ModelStructure structure) {
        var configured = strategySelector.selectStrategy(knowledgeBaseId);
        if (structure == null || configured.chunkSize() >= ModelStructure.MAX_SECTION_CHARACTERS) {
            return configured;
        }
        return new ChunkConfig(
                configured.strategy(),
                ModelStructure.MAX_SECTION_CHARACTERS,
                configured.overlapSize());
    }

    /** 文本文档：逐块 LLM 抽取后写入；写入失败降级跳过图谱事实，仍发布分块。 */
    private void persistExtractedFacts(
            RunContext run,
            List<StoredChunk> storedChunks,
            Long documentId,
            Runnable executionGuard) {
        var chunkFacts = extractFacts(run, storedChunks, documentId, executionGuard);
        executionGuard.run();
        try {
            extractionService.persist(run, chunkFacts, executionGuard);
        } catch (TaskExecutionInProgressException inProgress) {
            throw inProgress;
        } catch (Exception persistFailure) {
            log.warn(
                    "知识库实体消歧或事实写入失败，降级跳过图谱事实，documentId={}, runId={}, 原因={}",
                    documentId,
                    run.runId(),
                    persistFailure.getMessage());
        }
    }

    /**
     * 结构化文档：不调用 LLM，按证据句把导入器产出的三元组归属到分块（多命中取第一个），每块按单块事实上限分批构造后一次写入。
     *
     * <p>写入数必须等于产出数（约束拒绝、消歧丢弃都会使二者不等），否则文档失败且不发布；{@code persist} 抛错同样失败，不降级。
     */
    private void persistStructuredFacts(
            RunContext run,
            List<StoredChunk> storedChunks,
            ModelStructure structure,
            Runnable executionGuard) {
        var triples = structure.triples();
        var byChunk = new TreeMap<Integer, List<ExtractedTriple>>();
        for (var triple : triples) {
            byChunk.computeIfAbsent(locateChunk(storedChunks, triple), key -> new ArrayList<>())
                    .add(triple);
        }
        var chunkFacts = new ArrayList<ChunkFacts>();
        for (var entry : byChunk.entrySet()) {
            executionGuard.run();
            var chunk = storedChunks.get(entry.getKey());
            var context = new FocusContext(chunk.stableId(), chunk.content(), List.of(), List.of());
            var chunkTriples = entry.getValue();
            for (var from = 0;
                    from < chunkTriples.size();
                    from += EntityExtractionPrompt.MAX_FACTS_PER_CHUNK) {
                var to =
                        Math.min(
                                chunkTriples.size(),
                                from + EntityExtractionPrompt.MAX_FACTS_PER_CHUNK);
                chunkFacts.add(
                        extractionService.prepareDeterministic(
                                run, context, chunkTriples.subList(from, to)));
            }
        }
        executionGuard.run();
        var persisted =
                chunkFacts.isEmpty()
                        ? 0
                        : extractionService.persist(run, chunkFacts, executionGuard);
        if (persisted != triples.size()) {
            throw new NonRetryableTaskException(
                    "结构事实写入不完整：导入器产出 "
                            + triples.size()
                            + " 条，写入 "
                            + persisted
                            + " 条（类型约束拒绝或实体消歧丢弃），未发布该版本");
        }
    }

    /** 返回首个正文包含证据句的分块下标；找不到时以不可重试异常失败。 */
    private int locateChunk(List<StoredChunk> storedChunks, ExtractedTriple triple) {
        var quote = triple.evidenceQuote();
        if (quote != null && !quote.isBlank()) {
            for (var index = 0; index < storedChunks.size(); index++) {
                if (storedChunks.get(index).content().contains(quote)) {
                    return index;
                }
            }
        }
        throw new NonRetryableTaskException("结构三元组的证据句未落在任何分块内：" + quote);
    }

    /**
     * 按块并行抽取事实，同时进行的块数不超过 {@code extractionConcurrency}；结果按块顺序返回，单块失败降级跳过。
     *
     * <p>每块在独立虚拟线程执行并沿用当前组织与权限执行上下文。执行租约失效时不再启动新块，等进行中的块结束后抛出，不中断进行中的模型调用，避免其被记为结果未知。
     */
    private List<ChunkFacts> extractFacts(
            RunContext run,
            List<StoredChunk> storedChunks,
            Long documentId,
            Runnable executionGuard) {
        var context = InheritedContext.capture();
        var slots = new ChunkFacts[storedChunks.size()];
        var leaseLost = new AtomicReference<TaskExecutionInProgressException>();
        var permits = new Semaphore(Math.max(1, extractionConcurrency));
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (var index = 0; index < storedChunks.size() && leaseLost.get() == null; index++) {
                executionGuard.run();
                acquire(permits);
                if (leaseLost.get() != null) {
                    permits.release();
                    break;
                }
                var chunkIndex = index;
                executor.execute(
                        () -> {
                            try {
                                context.run(
                                        () ->
                                                slots[chunkIndex] =
                                                        extractChunk(
                                                                run,
                                                                storedChunks,
                                                                chunkIndex,
                                                                documentId,
                                                                executionGuard));
                            } catch (TaskExecutionInProgressException inProgress) {
                                leaseLost.compareAndSet(null, inProgress);
                            } finally {
                                permits.release();
                            }
                        });
            }
        }
        if (leaseLost.get() != null) {
            throw leaseLost.get();
        }
        return Arrays.stream(slots).filter(Objects::nonNull).toList();
    }

    /** 抽取单块；租约失效向上抛出，其余失败降级跳过该块并返回 null。 */
    private ChunkFacts extractChunk(
            RunContext run,
            List<StoredChunk> storedChunks,
            int index,
            Long documentId,
            Runnable executionGuard) {
        try {
            var context = contextAssembler.assemble(storedChunks, index, EXTRACTION_CONTEXT_BUDGET);
            return extractionService.extract(run, context, executionGuard);
        } catch (TaskExecutionInProgressException inProgress) {
            throw inProgress;
        } catch (Exception extractionFailure) {
            log.warn(
                    "知识库实体抽取失败，降级跳过该块（图投影可待 Neo4j 恢复后由管理员重建），documentId={}, runId={}, chunkIndex={}, 原因={}",
                    documentId,
                    run.runId(),
                    index,
                    extractionFailure.getMessage());
            return null;
        }
    }

    private void acquire(Semaphore permits) {
        try {
            permits.acquire();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("知识库事实抽取被中断", interrupted);
        }
    }

    /** 抽取子线程需要沿用的组织与权限执行上下文。 */
    private record InheritedContext(
            Long orgId,
            Long workspaceId,
            boolean ignoreOrg,
            PermissionExecutionContextHolder.PermissionExecutionContext permission) {

        static InheritedContext capture() {
            return new InheritedContext(
                    OrgContext.getCurrentOrgId(),
                    OrgContext.getCurrentWorkspaceId(),
                    OrgContext.isIgnore(),
                    PermissionExecutionContextHolder.get());
        }

        void run(Runnable action) {
            OrgContext.setCurrentOrgId(orgId);
            OrgContext.setCurrentWorkspaceId(workspaceId);
            OrgContext.setIgnore(ignoreOrg);
            try (var ignored =
                    permission == null
                            ? null
                            : PermissionExecutionContextHolder.useOwner(
                                    permission.ownerId(), permission.reason())) {
                action.run();
            } finally {
                OrgContext.clear();
            }
        }
    }

    private void ensureCurrentOrDefer(Runnable executionGuard, Exception failure) {
        try {
            executionGuard.run();
        } catch (TaskExecutionInProgressException inProgress) {
            inProgress.addSuppressed(failure);
            throw inProgress;
        }
    }

    private void updateProgress(
            Long documentId, PipelineStep step, int completed, Instant startTime) {
        progressMap.put(
                documentId,
                new PipelineProgress(
                        documentId,
                        step,
                        PipelineStep.values().length,
                        completed,
                        startTime,
                        null));
    }

    private void updateProgressError(Long documentId, String errorMessage, Instant startTime) {
        var current = progressMap.get(documentId);
        progressMap.put(
                documentId,
                new PipelineProgress(
                        documentId,
                        current == null ? PipelineStep.IMPORT : current.currentStep(),
                        PipelineStep.values().length,
                        current == null ? 0 : current.completedSteps(),
                        startTime,
                        errorMessage));
    }

    private void updateDocumentStatus(
            Long documentId, int status, int chunkCount, String errorMessage) {
        documentStatusPort.updateStatus(documentId, status, chunkCount, errorMessage);
    }

    private String truncate(String message) {
        if (message == null || message.length() <= MAX_ERROR_LENGTH) {
            return message;
        }
        return message.substring(0, MAX_ERROR_LENGTH);
    }
}
