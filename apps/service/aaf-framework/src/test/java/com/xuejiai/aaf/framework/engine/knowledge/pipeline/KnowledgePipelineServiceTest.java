package com.xuejiai.aaf.framework.engine.knowledge.pipeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.util.Optional;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;

import com.xuejiai.aaf.common.enums.knowledge.DocumentStatusEnum;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ImporterFactory;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;
import com.xuejiai.aaf.framework.engine.meta.runtime.NonRetryableTaskException;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

/** 入库管道对无导入器文件类型的失败契约测试（AAF-131 #13101）。 */
class KnowledgePipelineServiceTest extends BaseMockitoUnitTest {

    private static final long KNOWLEDGE_BASE_ID = 3L;
    private static final long DOCUMENT_ID = 11L;

    @Mock private ImporterFactory importerFactory;
    @Mock private KnowledgeDocumentStatusPort documentStatusPort;
    @Mock private KnowledgeSourceVersionPort sourceVersionPort;
    @Mock private TrustedKnowledgeStore truthStore;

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
}
