package com.xuejiai.aaf.module.knowledge.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.module.document.api.DocumentSourceApi;
import com.xuejiai.aaf.module.document.api.DocumentSourceApi.SourceDocument;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeBase;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeDocument;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeDocumentRepository;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;
import com.xuejiai.aaf.module.system.file.api.StoredFile;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

/** 知识库直传测试：3D 模型拒收（AAF-133 AC-20），其余文件走默认上传。 */
class KnowledgeDocumentUploadServiceTest extends BaseMockitoUnitTest {

    @Mock private KnowledgeDocumentRepository documentRepository;
    @Mock private KnowledgeDocumentQueueService queueService;
    @Mock private FileStoragePort fileStoragePort;
    @Mock private DocumentSourceApi documentSourceApi;

    @InjectMocks private KnowledgeDocumentUploadService service;

    private final KnowledgeBase knowledgeBase = new KnowledgeBase();

    @BeforeEach
    void setUp() {
        knowledgeBase.setId(3L);
        TransactionSynchronizationManager.initSynchronization();
    }

    @AfterEach
    void clearTransactionSynchronization() {
        TransactionSynchronizationManager.clearSynchronization();
    }

    @Test
    @DisplayName("Given glb 或 gltf 文件 When 知识库直传 Then 提示到资产管理上传且不上传不建档")
    void should_reject_with_asset_hint_when_model_uploaded() {
        // 准备参数
        var glb = new MockMultipartFile("files", "RobotExpressive.glb", null, new byte[] {1});
        var gltf = new MockMultipartFile("files", "scene.GLTF", null, new byte[] {1});

        // 调用 + 断言
        for (var file : new MultipartFile[] {glb, gltf}) {
            assertThatThrownBy(() -> service.upload(knowledgeBase, new MultipartFile[] {file}))
                    .isInstanceOf(BusinessException.class)
                    .hasMessage("3D 模型请在资产管理中上传");
        }
        verifyNoInteractions(fileStoragePort, documentSourceApi, documentRepository);
    }

    @Test
    @DisplayName("Given 普通 docx 文件 When 知识库直传 Then 沿用默认上传方法")
    void should_use_default_upload_when_file_is_not_model() {
        // 准备参数
        var file =
                new MockMultipartFile("files", "guide.docx", "application/msword", new byte[] {1});

        // mock 方法
        when(fileStoragePort.uploadCurrent(file)).thenReturn(stored("application/msword"));
        when(documentSourceApi.register(any())).thenReturn(sourceDocument());
        when(documentRepository.save(any(KnowledgeDocument.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        // 调用
        var documents = service.upload(knowledgeBase, new MultipartFile[] {file});

        // 断言
        verify(fileStoragePort).uploadCurrent(file);
        assertThat(documents)
                .singleElement()
                .extracting(KnowledgeDocument::getFileType)
                .isEqualTo("docx");
    }

    private static StoredFile stored(String mimeType) {
        return new StoredFile(
                9L, "k/file", "/api/system/files/9/content", "file", mimeType, 20, "hash", 5L);
    }

    private static SourceDocument sourceDocument() {
        return new SourceDocument(21L, 22L, "checksum", 9L, "k/file", 5L);
    }
}
