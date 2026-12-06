package com.xuejiai.aaf.module.knowledge.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import com.xuejiai.aaf.common.enums.knowledge.DocumentStatusEnum;
import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.engine.knowledge.security.DocumentMagicBytes;
import com.xuejiai.aaf.framework.storage.StorageException;
import com.xuejiai.aaf.framework.storage.UploadLimits;
import com.xuejiai.aaf.module.document.api.DocumentSourceApi;
import com.xuejiai.aaf.module.document.api.DocumentSourceApi.SourceDocumentCommand;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeBase;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeDocument;
import com.xuejiai.aaf.module.knowledge.enums.KnowledgeFileCategory;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeDocumentRepository;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;
import com.xuejiai.aaf.module.system.file.api.StoredFile;
import com.xuejiai.aaf.module.system.file.enums.FileStoragePurpose;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/** 知识库文档上传服务，负责文件持久化、文档建档及事务提交后入队。 */
@Slf4j
@Service
@RequiredArgsConstructor
public class KnowledgeDocumentUploadService {

    private static final long BYTES_PER_MB = 1024L * 1024;

    private final KnowledgeDocumentRepository documentRepository;
    private final KnowledgeDocumentQueueService queueService;
    private final FileStoragePort fileUploadService;
    private final DocumentSourceApi documentSourceApi;

    /** 知识库直传 glTF 模型的大小上限（字节），默认 50 MB。 */
    @Value("${aaf.knowledge.model-max-size-bytes:52428800}")
    private long modelMaxSizeBytes;

    /** 上传文档库不支持的文件（docx/html/glTF 模型）：只建来源档案，由异步处理冻结解析文本版本。 */
    @Transactional
    public List<KnowledgeDocument> upload(KnowledgeBase knowledgeBase, MultipartFile[] files) {
        if (files == null || files.length == 0) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            throw new IllegalStateException("知识库文档上传必须在事务中执行");
        }

        var uploadedKeys = new ArrayList<String>();
        var documents = new ArrayList<KnowledgeDocument>();
        registerTransactionCallbacks(uploadedKeys, documents);

        for (var file : files) {
            var originalFilename = file.getOriginalFilename();
            if (originalFilename == null || originalFilename.isBlank()) {
                throw exception(GlobalErrorCode.BAD_REQUEST);
            }
            var fileType = extractFileType(originalFilename);
            // glTF 模型走独立白名单与上限，其余扩展名沿用默认上传策略
            var sourceFile =
                    KnowledgeFileCategory.modelContentType(fileType)
                            .map(contentType -> uploadModel(file, fileType, contentType))
                            .orElseGet(() -> fileUploadService.uploadCurrent(file));
            uploadedKeys.add(sourceFile.key());
            var sourceDocument =
                    documentSourceApi.register(
                            new SourceDocumentCommand(
                                    sourceFile.fileId(),
                                    originalFilename,
                                    "knowledge_source",
                                    sourceFile.key(),
                                    null,
                                    sourceFile.uploaderId()));

            var document = new KnowledgeDocument();
            document.setKnowledgeBaseId(knowledgeBase.getId());
            document.setSourceDocumentId(sourceDocument.id());
            document.setUploadedBy(sourceFile.uploaderId());
            document.setSourceType("FILE");
            document.setSourceKey(sourceFile.key());
            document.setSourceUri(sourceFile.url());
            document.setTitle(originalFilename);
            document.setFilePath(sourceFile.key());
            document.setFileType(fileType);
            document.setFileSize(file.getSize());
            document.setStatus(DocumentStatusEnum.PENDING.getCode());
            document.setChunkCount(0);
            document.setOrgId(knowledgeBase.getOrgId());
            document.setWorkspaceId(knowledgeBase.getWorkspaceId());
            document.setOwnerId(knowledgeBase.getOwnerId());
            documents.add(documentRepository.save(document));
        }
        return List.copyOf(documents);
    }

    /**
     * 将文档库文档的固定版本正文作为知识来源导入，沿用普通上传的文件存储与异步处理链路。
     *
     * <p>知识文档直接引用该文档库文档，不再另建来源文档；正文另存为独立处理文件，删除知识文档只清理该处理文件。
     */
    @Transactional
    public KnowledgeDocument uploadResource(
            KnowledgeBase knowledgeBase,
            byte[] content,
            String filename,
            String contentType,
            Long sourceDocumentId,
            String sourceKey,
            String sourceType,
            String fileType,
            Long uploadedBy) {
        if (content == null
                || content.length == 0
                || filename == null
                || filename.isBlank()
                || sourceDocumentId == null
                || uploadedBy == null) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            throw new IllegalStateException("知识库资源导入必须在事务中执行");
        }

        var uploadedKeys = new ArrayList<String>();
        var documents = new ArrayList<KnowledgeDocument>();
        registerTransactionCallbacks(uploadedKeys, documents);

        var sourceFile =
                fileUploadService.uploadFromBytes(
                        content, filename, contentType, knowledgeBase.getOwnerId());
        uploadedKeys.add(sourceFile.key());
        var document = new KnowledgeDocument();
        document.setKnowledgeBaseId(knowledgeBase.getId());
        document.setSourceDocumentId(sourceDocumentId);
        document.setUploadedBy(uploadedBy);
        document.setSourceType(sourceType);
        document.setSourceKey(sourceKey);
        document.setSourceUri(sourceFile.url());
        document.setTitle(filename);
        document.setFilePath(sourceFile.key());
        document.setFileType(
                fileType == null || fileType.isBlank() ? extractFileType(filename) : fileType);
        document.setFileSize(sourceFile.size());
        document.setStatus(DocumentStatusEnum.PENDING.getCode());
        document.setChunkCount(0);
        document.setOrgId(knowledgeBase.getOrgId());
        document.setWorkspaceId(knowledgeBase.getWorkspaceId());
        document.setOwnerId(knowledgeBase.getOwnerId());
        var saved = documentRepository.save(document);
        documents.add(saved);
        return saved;
    }

    private void registerTransactionCallbacks(
            List<String> uploadedKeys, List<KnowledgeDocument> documents) {
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        RuntimeException firstFailure = null;
                        for (var document : documents) {
                            try {
                                queueService.enqueue(document);
                            } catch (RuntimeException failure) {
                                log.error("知识库文档任务入队失败，documentId={}", document.getId(), failure);
                                if (firstFailure == null) {
                                    firstFailure = failure;
                                }
                            }
                        }
                        if (firstFailure != null) {
                            throw firstFailure;
                        }
                    }

                    @Override
                    public void afterCompletion(int status) {
                        if (status != STATUS_ROLLED_BACK) {
                            return;
                        }
                        for (var key : uploadedKeys) {
                            try {
                                fileUploadService.requestDeleteByKey(key);
                            } catch (RuntimeException failure) {
                                log.warn("回滚后清理知识库文件失败，key={}", key, failure);
                            }
                        }
                    }
                });
    }

    private String extractFileType(String filename) {
        var dot = filename.lastIndexOf('.');
        return dot < 0 ? "unknown" : filename.substring(dot + 1).toLowerCase(java.util.Locale.ROOT);
    }

    /**
     * 上传 glTF 模型：先按声明大小判断超限（不读取内容），再校验文件头，最后以规范化 MIME 和模型专用限制走统一上传策略。
     *
     * <p>glb 只读取前 12 字节校验；gltf 为 JSON，需读取全文校验 {@code asset.version}（此时大小已确认不超限）。
     */
    private StoredFile uploadModel(MultipartFile file, String fileType, String contentType) {
        if (file.getSize() > modelMaxSizeBytes) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST,
                    "模型文件超过大小限制（最大 %d MB）".formatted(modelMaxSizeBytes / BYTES_PER_MB));
        }
        if (!DocumentMagicBytes.matches(readModelHeader(file, fileType), fileType)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "文件内容不是有效的 glTF 2.0 模型");
        }
        var limits = new UploadLimits(KnowledgeFileCategory.modelContentTypes(), modelMaxSizeBytes);
        return fileUploadService.uploadCurrent(
                new ContentTypeOverrideFile(file, contentType), FileStoragePurpose.MASTER, limits);
    }

    private byte[] readModelHeader(MultipartFile file, String fileType) {
        try {
            if ("glb".equals(fileType)) {
                try (var input = file.getInputStream()) {
                    return input.readNBytes(DocumentMagicBytes.GLB_HEADER_LENGTH);
                }
            }
            return file.getBytes();
        } catch (IOException failure) {
            throw new StorageException("模型文件读取失败", failure);
        }
    }

    /** 以规范化 MIME 替换浏览器上报值的上传文件视图，其余行为委托原文件。 */
    private record ContentTypeOverrideFile(MultipartFile delegate, String contentType)
            implements MultipartFile {

        @Override
        public String getName() {
            return delegate.getName();
        }

        @Override
        public String getOriginalFilename() {
            return delegate.getOriginalFilename();
        }

        @Override
        public String getContentType() {
            return contentType;
        }

        @Override
        public boolean isEmpty() {
            return delegate.isEmpty();
        }

        @Override
        public long getSize() {
            return delegate.getSize();
        }

        @Override
        public byte[] getBytes() throws IOException {
            return delegate.getBytes();
        }

        @Override
        public InputStream getInputStream() throws IOException {
            return delegate.getInputStream();
        }

        @Override
        public void transferTo(File dest) throws IOException {
            delegate.transferTo(dest);
        }
    }
}
