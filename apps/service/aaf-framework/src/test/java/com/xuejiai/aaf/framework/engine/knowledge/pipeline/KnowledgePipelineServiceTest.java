package com.xuejiai.aaf.framework.engine.knowledge.pipeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;

import com.xuejiai.aaf.common.enums.knowledge.DocumentStatusEnum;
import com.xuejiai.aaf.framework.engine.knowledge.chunker.AutoChunkStrategySelector;
import com.xuejiai.aaf.framework.engine.knowledge.chunker.ChunkConfig;
import com.xuejiai.aaf.framework.engine.knowledge.chunker.ChunkStrategy;
import com.xuejiai.aaf.framework.engine.knowledge.embedding.EmbeddingProperties;
import com.xuejiai.aaf.framework.engine.knowledge.graph.EntityExtractionPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.graph.EntityResolutionPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractionContract;
import com.xuejiai.aaf.framework.engine.knowledge.importer.DocumentImporter;
import com.xuejiai.aaf.framework.engine.knowledge.importer.DocumentSection;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ImportResult;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ImporterFactory;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.EntityTypeDef;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyNormalizationPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologySnapshot;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore;
import com.xuejiai.aaf.framework.engine.knowledge.pipeline.KnowledgeSourceVersionPort.SourceVersion;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeIngestConfigurationService;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;
import com.xuejiai.aaf.framework.engine.meta.runtime.NonRetryableTaskException;
import com.xuejiai.aaf.framework.intelligent.core.prompt.ResolvedPromptTemplate;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

/** 入库管道的失败契约（AAF-131 #13101）与本体快照冻结（AAF-122 #12207）测试。 */
class KnowledgePipelineServiceTest extends BaseMockitoUnitTest {

    private static final long KNOWLEDGE_BASE_ID = 3L;
    private static final long DOCUMENT_ID = 11L;

    @Mock private ImporterFactory importerFactory;
    @Mock private KnowledgeDocumentStatusPort documentStatusPort;
    @Mock private KnowledgeSourceVersionPort sourceVersionPort;
    @Mock private TrustedKnowledgeStore truthStore;
    @Mock private AutoChunkStrategySelector strategySelector;
    @Mock private KnowledgeIngestConfigurationService configurationService;
    @Mock private OntologyStore ontologyStore;
    @Mock private EmbeddingProperties embeddingProperties;

    @InjectMocks private KnowledgePipelineService service;

    @Test
    @DisplayName("Given 文件类型没有导入器 When 处理 Then 抛不可重试异常且文档以固定原因标记失败")
    void should_fail_non_retryable_with_fixed_reason_when_no_importer() {
        // mock 方法
        when(importerFactory.getImporter("robot.glb")).thenReturn(Optional.empty());

        // 调用 + 断言
        assertThatThrownBy(
                        () ->
                                service.process(
                                        KNOWLEDGE_BASE_ID,
                                        DOCUMENT_ID,
                                        new ByteArrayInputStream(new byte[] {1, 2, 3}),
                                        "robot.glb",
                                        () -> {}))
                .isInstanceOf(NonRetryableTaskException.class)
                .hasMessage(KnowledgePipelineService.UNSUPPORTED_FILE_TYPE_ERROR);

        // 断言
        assertThat(KnowledgePipelineService.UNSUPPORTED_FILE_TYPE_ERROR).isEqualTo("暂不支持解析该文件类型");
        verify(documentStatusPort)
                .updateStatus(
                        DOCUMENT_ID,
                        DocumentStatusEnum.FAILED.getCode(),
                        0,
                        KnowledgePipelineService.UNSUPPORTED_FILE_TYPE_ERROR);
        verifyNoInteractions(sourceVersionPort, truthStore);
        assertThat(service.getProgress(DOCUMENT_ID))
                .get()
                .extracting(PipelineProgress::errorMessage)
                .isEqualTo(KnowledgePipelineService.UNSUPPORTED_FILE_TYPE_ERROR);
    }

    @Test
    @DisplayName("Given 读取到本体快照 When 处理 Then beginRun 收到的快照与契约正是计算 fingerprint 的同一份且只读一次")
    void should_pass_same_snapshot_used_for_fingerprint_to_begin_run() {
        // 准备参数
        var ontology = ontology(1);
        stubIngestInputs();

        // mock 方法
        when(ontologyStore.currentSnapshot(KNOWLEDGE_BASE_ID)).thenReturn(ontology);
        stopAtBeginRun();

        // 调用
        process();

        // 断言
        var snapshotCaptor = ArgumentCaptor.forClass(OntologySnapshot.class);
        var contractCaptor = ArgumentCaptor.forClass(ExtractionContract.class);
        verify(truthStore)
                .beginRun(
                        eq(KNOWLEDGE_BASE_ID),
                        eq(DOCUMENT_ID),
                        eq(5L),
                        anyString(),
                        anyString(),
                        anyString(),
                        anyString(),
                        any(),
                        snapshotCaptor.capture(),
                        contractCaptor.capture(),
                        any());
        assertThat(snapshotCaptor.getValue()).isSameAs(ontology);
        assertThat(contractCaptor.getValue().ontology()).isSameAs(ontology);
        verify(ontologyStore, times(1)).currentSnapshot(KNOWLEDGE_BASE_ID);
    }

    @Test
    @DisplayName("Given 同一文档内容不变 When 本体版本不同 Then fingerprint 不同")
    void should_change_fingerprint_when_ontology_version_changes() {
        // 准备参数
        stubIngestInputs();

        // mock 方法
        when(ontologyStore.currentSnapshot(KNOWLEDGE_BASE_ID))
                .thenReturn(ontology(1))
                .thenReturn(ontology(2));
        stopAtBeginRun();

        // 调用
        process();
        process();

        // 断言
        var fingerprintCaptor = ArgumentCaptor.forClass(String.class);
        verify(truthStore, times(2))
                .beginRun(
                        any(),
                        any(),
                        any(),
                        anyString(),
                        fingerprintCaptor.capture(),
                        anyString(),
                        anyString(),
                        any(),
                        any(),
                        any(),
                        any());
        var fingerprints = fingerprintCaptor.getAllValues();
        assertThat(fingerprints.get(0)).isNotEqualTo(fingerprints.get(1));
    }

    private void process() {
        service.process(
                KNOWLEDGE_BASE_ID,
                DOCUMENT_ID,
                new ByteArrayInputStream("正文".getBytes()),
                "note.md",
                () -> {});
    }

    private void stubIngestInputs() {
        var importer = mock(DocumentImporter.class);
        try {
            when(importer.importDocument(any(), eq("note.md")))
                    .thenReturn(
                            new ImportResult(
                                    List.of(new DocumentSection("正文", 1, Map.of())),
                                    "note",
                                    2,
                                    null));
        } catch (java.io.IOException impossible) {
            throw new IllegalStateException(impossible);
        }
        when(importerFactory.getImporter("note.md")).thenReturn(Optional.of(importer));
        when(sourceVersionPort.freeze(eq(DOCUMENT_ID), eq("note.md"), anyString(), anyString()))
                .thenReturn(new SourceVersion(5L, "checksum"));
        when(strategySelector.selectStrategy(KNOWLEDGE_BASE_ID))
                .thenReturn(new ChunkConfig(ChunkStrategy.SEMANTIC_BOUNDARY, 800, 100));
        when(configurationService.resolve()).thenReturn(configuration());
        when(embeddingProperties.model()).thenReturn("embedding-model");
    }

    /** beginRun 之后的阶段不在本测试范围，让其抛出以结束处理。 */
    private void stopAtBeginRun() {
        when(truthStore.beginRun(
                        any(), any(), any(), any(), any(), any(), any(), any(), any(), any(),
                        any()))
                .thenThrow(new IllegalStateException("测试在 beginRun 处结束"));
    }

    private static OntologySnapshot ontology(int versionNo) {
        var types =
                List.of("CONCEPT", "OTHER").stream()
                        .map(
                                code ->
                                        new EntityTypeDef(
                                                UUID.nameUUIDFromBytes(code.getBytes()),
                                                code,
                                                code,
                                                code + " 定义",
                                                null,
                                                1))
                        .toList();
        return OntologySnapshot.create(
                KNOWLEDGE_BASE_ID,
                UUID.randomUUID(),
                versionNo,
                types,
                List.of(),
                Map.of(),
                Map.of());
    }

    private static KnowledgeIngestConfigurationService.Snapshot configuration() {
        return new KnowledgeIngestConfigurationService.Snapshot(
                template("aaf.knowledge.fact-extraction.system", 'a'),
                template("aaf.knowledge.fact-extraction.user", 'b'),
                EntityExtractionPrompt.OUTPUT_CONTRACT_VERSION,
                "extraction-model",
                template("aaf.knowledge.entity-resolution.system", 'c'),
                template("aaf.knowledge.entity-resolution.user", 'd'),
                EntityResolutionPrompt.OUTPUT_CONTRACT_VERSION,
                "resolution-model",
                template("aaf.knowledge.ontology-normalization.system", 'e'),
                template("aaf.knowledge.ontology-normalization.user", 'f'),
                OntologyNormalizationPrompt.OUTPUT_CONTRACT_VERSION,
                "0.08|0.2");
    }

    private static ResolvedPromptTemplate template(String name, char digestFill) {
        return new ResolvedPromptTemplate(name, 1, name, String.valueOf(digestFill).repeat(64));
    }
}
