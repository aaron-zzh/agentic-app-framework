package com.xuejiai.aaf.module.knowledge.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import java.util.ArrayList;
import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import com.xuejiai.aaf.common.enums.knowledge.DocumentStatusEnum;
import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.module.document.api.DocumentSourceApi;
import com.xuejiai.aaf.module.document.api.DocumentSourceApi.SourceDocumentCommand;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeBase;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeDocument;
import com.xuejiai.aaf.module.knowledge.enums.KnowledgeFileCategory;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeDocumentRepository;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/** 知识库文档上传服务，负责文件持久化、文档建档及事务提交后入队。 */
@Slf4j
@Service
@RequiredArgsConstructor
public class KnowledgeDocumentUploadService {

    private final KnowledgeDocumentRepository documentRepository;
    private final KnowledgeDocumentQueueService queueService;
    private final FileStoragePort fileUploadService;
    private final DocumentSourceApi documentSourceApi;

    /** 上传文档库不支持的文件（docx/html 等）：只建来源档案，由异步处理冻结解析文本版本；3D 模型拒收。 */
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
            // 3D 模型只能经资产管理派生入库，知识库直传明确拒收
            if (KnowledgeFileCategory.modelFileTypes().contains(fileType)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "3D 模型请在资产管理中上传");
            }
            var sourceFile = fileUploadService.uploadCurrent(file);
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

    /**
     * 新建派生知识文档：不持有存储文件，内容在处理时经派生来源提供者取得；事务提交后入队，与资源导入共用事务回调。
     *
     * <p>来源档案以当前操作者（{@code uploadedBy}）建档且不关联文件，清理知识文档时不会连带释放来源对象的文件；文档的组织、工作区与所有者取知识库。
     * 调用方负责知识库写权限与来源键前缀校验。
     */
    @Transactional
    KnowledgeDocument createDerived(
            KnowledgeBase knowledgeBase,
            String title,
            String sourceKey,
            String fileType,
            long fileSize,
            Long uploadedBy) {
        if (title == null || title.isBlank() || sourceKey == null || uploadedBy == null) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            throw new IllegalStateException("派生知识文档建档必须在事务中执行");
        }

        var documents = new ArrayList<KnowledgeDocument>();
        registerTransactionCallbacks(List.of(), documents);

        var document = new KnowledgeDocument();
        var sourceDocument =
                documentSourceApi.register(
                        new SourceDocumentCommand(
                                null,
                                title,
                                "knowledge_source",
                                "knowledge-derived:" + document.getStableId(),
                                null,
                                uploadedBy));
        document.setKnowledgeBaseId(knowledgeBase.getId());
        document.setSourceDocumentId(sourceDocument.id());
        document.setUploadedBy(uploadedBy);
        document.setSourceType("BUSINESS_OBJECT");
        document.setSourceKey(sourceKey);
        document.setTitle(title);
        document.setFileType(fileType);
        document.setFileSize(fileSize);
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
}
