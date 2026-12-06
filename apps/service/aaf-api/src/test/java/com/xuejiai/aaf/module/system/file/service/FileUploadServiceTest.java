package com.xuejiai.aaf.module.system.file.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.io.InputStream;
import java.time.Duration;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.springframework.mock.web.MockMultipartFile;

import com.xuejiai.aaf.framework.storage.StorageClient;
import com.xuejiai.aaf.framework.storage.StorageException;
import com.xuejiai.aaf.framework.storage.StorageType;
import com.xuejiai.aaf.framework.storage.UploadLimits;
import com.xuejiai.aaf.module.system.file.api.StoredFile;
import com.xuejiai.aaf.module.system.file.config.FileStorageProperties;
import com.xuejiai.aaf.module.system.file.enums.FileStoragePurpose;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

/** 上传门面按调用方限制校验的测试（AAF-131 #13101）。 */
class FileUploadServiceTest extends BaseMockitoUnitTest {

    private static final String GLB_MIME = "model/gltf-binary";
    private static final UploadLimits MODEL_LIMITS =
            new UploadLimits(Set.of(GLB_MIME, "model/gltf+json"), 50L * 1024 * 1024);
    private static final byte[] GLB_BYTES = {'g', 'l', 'T', 'F', 2, 0, 0, 0, 12, 0, 0, 0};

    @Mock private FileRecordService fileRecordService;
    @Mock private FileStorageReferenceService storageReferenceService;
    @Mock private FileStorageProperties storageProperties;
    @Mock private StorageClient storageClient;

    @InjectMocks private FileUploadService service;

    @BeforeEach
    void setUp() {
        when(storageReferenceService.resolveUploadTarget(FileStoragePurpose.MASTER))
                .thenReturn(
                        new StorageRouter.ResolvedStorage(
                                7L,
                                StorageType.LOCAL,
                                null,
                                false,
                                Duration.ofMinutes(5),
                                storageClient));
    }

    @Test
    @DisplayName("Given 默认上传限制 When 系统文件上传 GLB Then 拒绝且不写存储")
    void should_reject_glb_when_using_default_limits() {
        // 准备参数
        when(storageProperties.uploadLimits()).thenReturn(UploadLimits.defaults());
        var file = new MockMultipartFile("file", "robot.glb", GLB_MIME, GLB_BYTES);
        var octetFile =
                new MockMultipartFile("file", "robot.glb", "application/octet-stream", GLB_BYTES);

        // 调用 + 断言
        assertThatThrownBy(() -> service.uploadCurrent(file, FileStoragePurpose.MASTER))
                .isInstanceOf(StorageException.class)
                .hasMessageContaining("不允许的文件类型");
        assertThatThrownBy(() -> service.uploadCurrent(octetFile))
                .isInstanceOf(StorageException.class)
                .hasMessageContaining("不允许的文件类型");
        verifyNoInteractions(storageClient, fileRecordService);
    }

    @Test
    @DisplayName("Given 模型专用限制 When 上传 GLB Then 以文件 MIME 写入存储与文件记录")
    void should_store_with_file_mime_when_using_model_limits() {
        // 准备参数
        var file = new MockMultipartFile("file", "robot.glb", GLB_MIME, GLB_BYTES);
        var stored =
                new StoredFile(
                        1L, "k/robot.glb", "/files/1", "robot.glb", GLB_MIME, 12, "hash", 5L);

        // mock 方法
        when(storageClient.upload(any(InputStream.class), eq("robot.glb"), eq(GLB_MIME)))
                .thenReturn("k/robot.glb");
        when(fileRecordService.registerCurrentForStorage(
                        eq("k/robot.glb"),
                        eq("robot.glb"),
                        eq(GLB_MIME),
                        eq(12L),
                        anyString(),
                        eq(7L)))
                .thenReturn(stored);

        // 调用
        var result = service.uploadCurrent(file, FileStoragePurpose.MASTER, MODEL_LIMITS);

        // 断言
        assertThat(result).isSameAs(stored);
        verify(storageClient).upload(any(InputStream.class), eq("robot.glb"), eq(GLB_MIME));
    }

    @Test
    @DisplayName("Given 模型专用限制 When 上传主动内容扩展名 Then 仍被主动内容拦截")
    void should_still_block_active_content_when_using_model_limits() {
        // 准备参数
        var file = new MockMultipartFile("file", "evil.svg", GLB_MIME, GLB_BYTES);

        // 调用 + 断言
        assertThatThrownBy(
                        () -> service.uploadCurrent(file, FileStoragePurpose.MASTER, MODEL_LIMITS))
                .isInstanceOf(StorageException.class)
                .hasMessageContaining("主动内容");
        verifyNoInteractions(storageClient, fileRecordService);
    }

    @Test
    @DisplayName("Given 模型专用限制 When 文件超过上限 Then 拒绝且不写存储")
    void should_reject_oversized_file_when_using_model_limits() {
        // 准备参数
        var limits = new UploadLimits(Set.of(GLB_MIME), 4L);
        var file = new MockMultipartFile("file", "robot.glb", GLB_MIME, GLB_BYTES);

        // 调用 + 断言
        assertThatThrownBy(() -> service.uploadCurrent(file, FileStoragePurpose.MASTER, limits))
                .isInstanceOf(StorageException.class)
                .hasMessageContaining("大小限制");
        verifyNoInteractions(storageClient, fileRecordService);
        verify(storageReferenceService).resolveUploadTarget(FileStoragePurpose.MASTER);
    }
}
