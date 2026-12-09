package com.xuejiai.aaf.module.knowledge.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;

import com.xuejiai.aaf.common.enums.knowledge.DocumentStatusEnum;
import com.xuejiai.aaf.framework.engine.knowledge.pipeline.ImportSource;
import com.xuejiai.aaf.framework.engine.knowledge.pipeline.KnowledgePipelineService;
import com.xuejiai.aaf.framework.engine.knowledge.pipeline.PipelineResult;
import com.xuejiai.aaf.framework.messaging.event.SysEventPublisher;
import com.xuejiai.aaf.framework.security.PermissionExecutionService;
import com.xuejiai.aaf.framework.task.queue.AsyncTaskMessage;
import com.xuejiai.aaf.framework.task.queue.TaskQueue;
import com.xuejiai.aaf.module.knowledge.api.KnowledgeDerivedSourceProvider;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeDocument;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeDocumentRepository;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

/** 派生文档新修订的处理分流（AAF-133 #13305，B1 回归）。 */
class KnowledgeDocumentQueueServiceTest extends BaseMockitoUnitTest {

    private static final String PREFIX = "asset-model:";
    private static final String OBJECT_PREFIX = PREFIX + "6f0c2c1e-0000-4000-8000-000000000001:";

    @Mock private TaskQueue taskQueue;
    @Mock private KnowledgeDocumentRepository documentRepository;
    @Mock private FileStoragePort fileStoragePort;
    @Mock private KnowledgePipelineService pipelineService;
    @Mock private PermissionExecutionService permissionExecutionService;
    @Mock private KnowledgeDocumentExecutionLeaseService executionLeaseService;
    @Mock private SysEventPublisher eventPublisher;
    @Mock private KnowledgeDerivedSourceProvider provider;

    private KnowledgeDocumentQueueService service;

    @BeforeEach
    void setUp() {
        when(provider.sourceKeyPrefix()).thenReturn(PREFIX);
        when(provider.managedBy()).thenReturn("资产管理");
        service =
                new KnowledgeDocumentQueueService(
                        taskQueue,
                        documentRepository,
                        fileStoragePort,
                        pipelineService,
                        permissionExecutionService,
                        executionLeaseService,
                        eventPublisher,
                        new KnowledgeDerivedSourceRegistry(List.of(provider)));
    }

    @Test
    @DisplayName("Given 旧修订任务已完成 When 新修订文档入队并执行 Then 任务 ID 不同且经提供者实际执行管道")
    void should_run_pipeline_with_provider_when_new_revision_document_is_processed()
            throws Exception {
        // 准备参数
        var previous = derivedDocument(11L, OBJECT_PREFIX + "r1");
        previous.setStatus(DocumentStatusEnum.COMPLETED.getCode());
        var current = derivedDocument(12L, OBJECT_PREFIX + "r2");

        // mock 方法
        when(documentRepository.findById(12L)).thenReturn(Optional.of(current));
        doAnswer(
                        invocation -> {
                            invocation.<Runnable>getArgument(2).run();
                            return null;
                        })
                .when(permissionExecutionService)
                .runAsOwner(eq(7L), anyString(), any(Runnable.class));
        doAnswer(
                        invocation -> {
                            invocation
                                    .<KnowledgeDocumentExecutionLeaseService.GuardedAction>
                                            getArgument(1)
                                    .run(() -> {});
                            return null;
                        })
                .when(executionLeaseService)
                .execute(eq(12L), any(KnowledgeDocumentExecutionLeaseService.GuardedAction.class));
        when(pipelineService.processImported(
                        eq(3L), eq(12L), eq("机器人"), any(ImportSource.class), any()))
                .thenAnswer(
                        invocation -> {
                            invocation.<ImportSource>getArgument(3).load();
                            return new PipelineResult(true, 12L, 1, 1, 0L, null);
                        });

        // 调用
        service.enqueue(current);
        var task = ArgumentCaptor.forClass(AsyncTaskMessage.class);
        verify(taskQueue).enqueue(task.capture());
        service.handle(task.getValue().id(), task.getValue().payload());

        // 断言
        assertThat(task.getValue().id())
                .isNotEqualTo(
                        KnowledgeDocumentQueueService.taskId(
                                previous.getId(), previous.getStableId()));
        verify(provider).load(OBJECT_PREFIX + "r2");
        verifyNoInteractions(fileStoragePort);
    }

    private static KnowledgeDocument derivedDocument(Long id, String sourceKey) {
        var document = new KnowledgeDocument();
        document.setId(id);
        document.setKnowledgeBaseId(3L);
        document.setSourceType("BUSINESS_OBJECT");
        document.setSourceKey(sourceKey);
        document.setTitle("机器人");
        document.setOwnerId(7L);
        document.setOrgId(5L);
        document.setWorkspaceId(9L);
        document.setStatus(DocumentStatusEnum.PENDING.getCode());
        return document;
    }
}
