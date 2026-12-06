package com.xuejiai.aaf.module.knowledge.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.framework.storage.UploadLimits;
import com.xuejiai.aaf.module.document.api.DocumentSourceApi;
import com.xuejiai.aaf.module.document.api.DocumentSourceApi.SourceDocument;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeBase;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeDocument;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeDocumentRepository;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;
import com.xuejiai.aaf.module.system.file.api.StoredFile;
import com.xuejiai.aaf.module.system.file.enums.FileStoragePurpose;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

/** 知识库直传 glTF 模型分支测试（AAF-131 #13101）。 */
class KnowledgeDocumentUploadServiceTest extends BaseMockitoUnitTest {

    private static final long MODEL_MAX_BYTES = 50L * 1024 * 1024;
    private static final byte[] GLB_HEADER = {'g', 'l', 'T', 'F', 2, 0, 0, 0, 20, 0, 0, 0};

    @Mock private KnowledgeDocumentRepository documentRepository;
    @Mock private KnowledgeDocumentQueueService queueService;
    @Mock private FileStoragePort fileStoragePort;
    @Mock private DocumentSourceApi documentSourceApi;

    @InjectMocks private KnowledgeDocumentUploadService service;

    private final KnowledgeBase knowledgeBase = new KnowledgeBase();

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(service, "modelMaxSizeBytes", MODEL_MAX_BYTES);
        knowledgeBase.setId(3L);
        TransactionSynchronizationManager.initSynchronization();
    }

    @AfterEach
    void clearTransactionSynchronization() {
        TransactionSynchronizationManager.clearSynchronization();
    }

    @Test
    @DisplayName("Given 合法 GLB When 知识库直传 Then 以规范 MIME 与模型专用限制上传并建档")
    void should_upload_with_normalized_mime_and_model_limits_when_glb_valid() throws IOException {
        // 准备参数
        var content = glbContent();
        var file =
                new MockMultipartFile(
                        "files", "RobotExpressive.glb", "application/octet-stream", content);

        // mock 方法
        when(fileStoragePort.uploadCurrent(
                        any(MultipartFile.class),
                        eq(FileStoragePurpose.MASTER),
                        any(UploadLimits.class)))
                .thenReturn(stored("model/gltf-binary"));
        when(documentSourceApi.register(any())).thenReturn(sourceDocument());
        when(documentRepository.save(any(KnowledgeDocument.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        // 调用
        var documents = service.upload(knowledgeBase, new MultipartFile[] {file});

        // 断言
        var fileCaptor = ArgumentCaptor.forClass(MultipartFile.class);
        var limitsCaptor = ArgumentCaptor.forClass(UploadLimits.class);
        verify(fileStoragePort)
                .uploadCurrent(
                        fileCaptor.capture(),
                        eq(FileStoragePurpose.MASTER),
                        limitsCaptor.capture());
        assertThat(fileCaptor.getValue().getContentType()).isEqualTo("model/gltf-binary");
        assertThat(fileCaptor.getValue().getOriginalFilename()).isEqualTo("RobotExpressive.glb");
        assertThat(fileCaptor.getValue().getBytes()).isEqualTo(content);
        assertThat(limitsCaptor.getValue().allowedContentTypes())
                .containsExactlyInAnyOrder("model/gltf-binary", "model/gltf+json");
        assertThat(limitsCaptor.getValue().maxSizeBytes()).isEqualTo(MODEL_MAX_BYTES);
        verify(fileStoragePort, never()).uploadCurrent(any(MultipartFile.class));
        assertThat(documents)
                .singleElement()
                .extracting(KnowledgeDocument::getFileType)
                .isEqualTo("glb");
    }

    @Test
    @DisplayName("Given 合法 glTF JSON When 知识库直传 Then MIME 规范化为 model/gltf+json")
    void should_normalize_gltf_mime_when_gltf_valid() {
        // 准备参数
        var file =
                new MockMultipartFile(
                        "files",
                        "scene.gltf",
                        "application/json",
                        "{\"asset\":{\"version\":\"2.0\"}}".getBytes(StandardCharsets.UTF_8));

        // mock 方法
        when(fileStoragePort.uploadCurrent(
                        any(MultipartFile.class),
                        eq(FileStoragePurpose.MASTER),
                        any(UploadLimits.class)))
                .thenReturn(stored("model/gltf+json"));
        when(documentSourceApi.register(any())).thenReturn(sourceDocument());
        when(documentRepository.save(any(KnowledgeDocument.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        // 调用
        service.upload(knowledgeBase, new MultipartFile[] {file});

        // 断言
        var fileCaptor = ArgumentCaptor.forClass(MultipartFile.class);
        verify(fileStoragePort)
                .uploadCurrent(
                        fileCaptor.capture(),
                        eq(FileStoragePurpose.MASTER),
                        any(UploadLimits.class));
        assertThat(fileCaptor.getValue().getContentType()).isEqualTo("model/gltf+json");
    }

    @Test
    @DisplayName("Given 扩展名为 glb 但文件头不是 glTF When 知识库直传 Then 拒绝且不上传不建档")
    void should_reject_when_glb_extension_forged() {
        // 准备参数
        var file =
                new MockMultipartFile(
                        "files",
                        "fake.glb",
                        "model/gltf-binary",
                        "%PDF-1.7 伪造".getBytes(StandardCharsets.UTF_8));

        // 调用 + 断言
        assertThatThrownBy(() -> service.upload(knowledgeBase, new MultipartFile[] {file}))
                .isInstanceOf(BusinessException.class)
                .hasMessage("文件内容不是有效的 glTF 2.0 模型")
                .extracting("code")
                .isEqualTo(400);
        verifyNoInteractions(fileStoragePort, documentSourceApi, documentRepository);
    }

    @Test
    @DisplayName("Given 超过 50 MB 的 glb When 知识库直传 Then 按声明大小拒绝且不读取内容")
    void should_reject_by_size_without_reading_bytes_when_glb_oversized() throws IOException {
        // 准备参数
        var file = mock(MultipartFile.class);
        when(file.getOriginalFilename()).thenReturn("huge.glb");
        when(file.getSize()).thenReturn(MODEL_MAX_BYTES + 1);

        // 调用 + 断言
        assertThatThrownBy(() -> service.upload(knowledgeBase, new MultipartFile[] {file}))
                .isInstanceOf(BusinessException.class)
                .hasMessage("模型文件超过大小限制（最大 50 MB）");
        verify(file, never()).getInputStream();
        verify(file, never()).getBytes();
        verifyNoInteractions(fileStoragePort, documentSourceApi, documentRepository);
    }

    @Test
    @DisplayName("Given 合法 glb When 头校验 Then 只读取前 12 字节")
    void should_read_only_header_when_glb_checked() throws IOException {
        // 准备参数
        var file = mock(MultipartFile.class);
        var input = new CountingInputStream(glbContent());
        when(file.getOriginalFilename()).thenReturn("robot.glb");
        when(file.getSize()).thenReturn((long) glbContent().length);
        when(file.getInputStream()).thenReturn(input);

        // mock 方法
        when(fileStoragePort.uploadCurrent(
                        any(MultipartFile.class),
                        eq(FileStoragePurpose.MASTER),
                        any(UploadLimits.class)))
                .thenReturn(stored("model/gltf-binary"));
        when(documentSourceApi.register(any())).thenReturn(sourceDocument());
        when(documentRepository.save(any(KnowledgeDocument.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        // 调用
        service.upload(knowledgeBase, new MultipartFile[] {file});

        // 断言
        assertThat(input.readCount).isEqualTo(12);
        verify(file, never()).getBytes();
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
        verify(fileStoragePort, never())
                .uploadCurrent(
                        any(MultipartFile.class),
                        any(FileStoragePurpose.class),
                        any(UploadLimits.class));
        assertThat(documents)
                .singleElement()
                .extracting(KnowledgeDocument::getFileType)
                .isEqualTo("docx");
    }

    private static byte[] glbContent() {
        var content = new byte[20];
        System.arraycopy(GLB_HEADER, 0, content, 0, GLB_HEADER.length);
        return content;
    }

    private static StoredFile stored(String mimeType) {
        return new StoredFile(
                9L, "k/file", "/api/system/files/9/content", "file", mimeType, 20, "hash", 5L);
    }

    private static SourceDocument sourceDocument() {
        return new SourceDocument(21L, 22L, "checksum", 9L, "k/file", 5L);
    }

    /** 记录实际读取字节数的输入流。 */
    private static final class CountingInputStream extends InputStream {

        private final InputStream delegate;
        private int readCount;

        private CountingInputStream(byte[] content) {
            this.delegate = new ByteArrayInputStream(content);
        }

        @Override
        public int read() throws IOException {
            var value = delegate.read();
            if (value >= 0) {
                readCount++;
            }
            return value;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            var count = delegate.read(buffer, offset, length);
            if (count > 0) {
                readCount += count;
            }
            return count;
        }
    }
}
