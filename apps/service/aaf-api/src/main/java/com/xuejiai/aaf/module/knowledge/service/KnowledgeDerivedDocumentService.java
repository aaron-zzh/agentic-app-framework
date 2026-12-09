package com.xuejiai.aaf.module.knowledge.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.knowledge.api.KnowledgeDerivedDocumentApi;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeBase;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeDocument;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeBaseRepository;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeDocumentRepository;
import com.xuejiai.aaf.module.system.log.service.AuditLogService;

import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 派生知识文档维护：内容变化以新修订来源键"撤回旧文档 + 新建"，与文档库导入同一模式，新文档天然产生新处理任务。
 *
 * <p>派生文档的组织取知识库，可能与调用方不同（如公共知识库），知识库权限校验通过后按知识库 ID 在忽略组织过滤下读写文档。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class KnowledgeDerivedDocumentService implements KnowledgeDerivedDocumentApi {

    private static final String UNREADABLE_KNOWLEDGE_BASE_NAME = "无权查看的知识库";
    private static final String AUDIT_ENTITY_TYPE = "ai_knowledge_document";
    private static final String TITLE_REQUIRED_MESSAGE = "派生文档标题不能为空";
    private static final char LIKE_ESCAPE = '\\';

    private final KnowledgeBaseService knowledgeBaseService;
    private final KnowledgeBaseRepository knowledgeBaseRepository;
    private final KnowledgeDocumentRepository documentRepository;
    private final KnowledgeDocumentUploadService uploadService;
    private final KnowledgeDerivedSourceRegistry registry;
    private final OperatorContext operatorContext;
    private final AuditLogService auditLogService;

    @Override
    public void requireWritable(Collection<Long> knowledgeBaseIds) {
        if (knowledgeBaseIds == null) {
            return;
        }
        new LinkedHashSet<>(knowledgeBaseIds)
                .forEach(knowledgeBaseService::requireWritableKnowledgeBase);
    }

    @Override
    public Set<Long> filterWritable(Collection<Long> knowledgeBaseIds) {
        if (knowledgeBaseIds == null || knowledgeBaseIds.isEmpty()) {
            return Set.of();
        }
        var writable = new LinkedHashSet<Long>();
        for (var id : new LinkedHashSet<>(knowledgeBaseIds)) {
            try {
                knowledgeBaseService.requireWritableKnowledgeBase(id);
                writable.add(id);
            } catch (BusinessException denied) {
                // 无写权限或不可见，跳过
            }
        }
        return Set.copyOf(writable);
    }

    @Override
    @Transactional
    public DerivedDocumentView ensure(DerivedDocumentCommand command) {
        if (command == null
                || command.knowledgeBaseId() == null
                || command.revision() < 1
                || command.fileSize() < 0) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        var ref = requireRef(command.ref());
        var title = requireTitle(command.title());
        requireTransaction();
        var knowledgeBase =
                knowledgeBaseService.requireWritableKnowledgeBase(command.knowledgeBaseId());
        var sourceKey = ref.sourceKey(command.revision());
        var existing =
                OrgContext.runIgnoring(
                        () ->
                                documentRepository
                                        .findByKnowledgeBaseIdAndSourceKeyAndDeletedFalse(
                                                knowledgeBase.getId(), sourceKey)
                                        .filter(this::isDerived)
                                        .map(
                                                document -> {
                                                    document.setTitle(title);
                                                    document.setFileSize(command.fileSize());
                                                    return documentRepository.save(document);
                                                }));
        if (existing.isPresent()) {
            return toView(existing.get(), knowledgeBase.getName(), ref);
        }
        // 旧修订正在处理时执行租约抛 TaskExecutionInProgressException，调用方事务整体回滚
        OrgContext.runIgnoring(
                () ->
                        objectDocuments(knowledgeBase.getId(), ref)
                                .forEach(
                                        previous ->
                                                knowledgeBaseService.revokeAndDeleteDocument(
                                                        knowledgeBase.getId(), previous.getId())));
        var operatorId =
                operatorContext
                        .currentOwnerId()
                        .orElseThrow(() -> exception(GlobalErrorCode.UNAUTHORIZED));
        var saved =
                uploadService.createDerived(
                        knowledgeBase,
                        title,
                        sourceKey,
                        command.fileType(),
                        command.fileSize(),
                        operatorId);
        return toView(saved, knowledgeBase.getName(), ref);
    }

    @Override
    @Transactional
    public void rename(DerivedObjectRef ref, String title, String reason) {
        var checkedRef = requireRef(ref);
        var newTitle = requireTitle(title);
        var renamed =
                OrgContext.runIgnoring(
                        () ->
                                allObjectDocuments(checkedRef).stream()
                                        .filter(document -> !newTitle.equals(document.getTitle()))
                                        .map(
                                                document -> {
                                                    document.setTitle(newTitle);
                                                    return documentRepository.save(document);
                                                })
                                        .toList());
        renamed.forEach(document -> audit(document, checkedRef, "DERIVED_RENAME", reason));
    }

    @Override
    @Transactional
    public void revoke(Long knowledgeBaseId, DerivedObjectRef ref, String reason) {
        if (knowledgeBaseId == null) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        var checkedRef = requireRef(ref);
        requireTransaction();
        // 系统执行：不要求当前操作者仍有该知识库写权限
        var revoked =
                OrgContext.runIgnoring(
                        () -> {
                            var documents = objectDocuments(knowledgeBaseId, checkedRef);
                            documents.forEach(
                                    document ->
                                            knowledgeBaseService.revokeAndDeleteDocument(
                                                    knowledgeBaseId, document.getId()));
                            return documents;
                        });
        revoked.forEach(
                document -> {
                    log.info(
                            "撤回派生知识文档，knowledgeBaseId={}, documentId={}, sourceKey={}, reason={}",
                            knowledgeBaseId,
                            document.getId(),
                            document.getSourceKey(),
                            reason);
                    audit(document, checkedRef, "DERIVED_REVOKE", reason);
                });
    }

    @Override
    @Transactional(readOnly = true)
    public List<DerivedDocumentView> list(DerivedObjectRef ref) {
        var checkedRef = requireRef(ref);
        var documents = OrgContext.runIgnoring(() -> allObjectDocuments(checkedRef));
        return namedViews(documents, document -> checkedRef);
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, List<DerivedDocumentView>> listByObjects(
            String providerPrefix, Collection<String> objectIds) {
        if (objectIds == null || objectIds.isEmpty()) {
            return Map.of();
        }
        var refs = new LinkedHashMap<String, DerivedObjectRef>();
        for (var objectId : objectIds) {
            refs.put(objectId, requireRef(new DerivedObjectRef(providerPrefix, objectId)));
        }
        var prefixes = refs.values().stream().map(DerivedObjectRef::objectPrefix).toList();
        Specification<KnowledgeDocument> spec =
                (root, query, builder) ->
                        builder.and(
                                builder.equal(
                                        root.get("sourceType"),
                                        KnowledgeDerivedSourceRegistry.DERIVED_SOURCE_TYPE),
                                builder.isFalse(root.<Boolean>get("deleted")),
                                builder.or(
                                        prefixes.stream()
                                                .map(
                                                        prefix ->
                                                                builder.like(
                                                                        root.<String>get(
                                                                                "sourceKey"),
                                                                        escapeLike(prefix) + "%",
                                                                        LIKE_ESCAPE))
                                                .toArray(Predicate[]::new)));
        var documents =
                OrgContext.runIgnoring(
                        () ->
                                documentRepository.findAll(spec).stream()
                                        .filter(this::isDerived)
                                        .toList());
        Function<KnowledgeDocument, DerivedObjectRef> refOf =
                document ->
                        refs.values().stream()
                                .filter(
                                        ref ->
                                                document.getSourceKey()
                                                        .startsWith(ref.objectPrefix()))
                                .findFirst()
                                .orElseThrow();
        var views = namedViews(documents, refOf);
        var grouped = new LinkedHashMap<String, List<DerivedDocumentView>>();
        for (var index = 0; index < views.size(); index++) {
            grouped.computeIfAbsent(
                            refOf.apply(documents.get(index)).objectId(), key -> new ArrayList<>())
                    .add(views.get(index));
        }
        return grouped;
    }

    /** 组装视图：知识库名称批量查询，无读权限的知识库以"无权查看的知识库"代替。 */
    private List<DerivedDocumentView> namedViews(
            List<KnowledgeDocument> documents,
            Function<KnowledgeDocument, DerivedObjectRef> refOf) {
        if (documents.isEmpty()) {
            return List.of();
        }
        var knowledgeBaseIds =
                documents.stream()
                        .map(KnowledgeDocument::getKnowledgeBaseId)
                        .collect(Collectors.toCollection(LinkedHashSet::new));
        var names = OrgContext.runIgnoring(() -> knowledgeBaseNames(knowledgeBaseIds));
        var readable = new LinkedHashMap<Long, Boolean>();
        knowledgeBaseIds.forEach(id -> readable.put(id, knowledgeBaseService.isReadable(id)));
        return documents.stream()
                .map(
                        document -> {
                            var knowledgeBaseId = document.getKnowledgeBaseId();
                            var name =
                                    Boolean.TRUE.equals(readable.get(knowledgeBaseId))
                                            ? names.get(knowledgeBaseId)
                                            : UNREADABLE_KNOWLEDGE_BASE_NAME;
                            return toView(document, name, refOf.apply(document));
                        })
                .toList();
    }

    /** LIKE 模式转义：来源键中的 %、_ 与转义符按字面匹配。 */
    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    @Override
    @Transactional(readOnly = true)
    public DerivedDocumentView requireReadable(
            Long knowledgeBaseId, Long documentId, String providerPrefix) {
        if (documentId == null) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        return listReadable(knowledgeBaseId, List.of(documentId), providerPrefix).stream()
                .findFirst()
                .orElseThrow(() -> exception(GlobalErrorCode.NOT_FOUND));
    }

    @Override
    @Transactional(readOnly = true)
    public List<DerivedDocumentView> listReadable(
            Long knowledgeBaseId, Collection<Long> documentIds, String providerPrefix) {
        if (knowledgeBaseId == null) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        registry.requireRegistered(providerPrefix);
        var knowledgeBase = knowledgeBaseService.requireReadableKnowledgeBase(knowledgeBaseId);
        if (documentIds == null || documentIds.isEmpty()) {
            return List.of();
        }
        var documents =
                OrgContext.runIgnoring(
                        () -> documentRepository.findAllById(new LinkedHashSet<>(documentIds)));
        return documents.stream()
                .filter(document -> knowledgeBaseId.equals(document.getKnowledgeBaseId()))
                .filter(this::isDerived)
                .filter(document -> document.getSourceKey().startsWith(providerPrefix))
                .map(document -> toView(document, knowledgeBase.getName(), null))
                .toList();
    }

    /** 校验前缀已登记且对象 ID 不含分隔符，避免一个对象前缀覆盖另一个对象。 */
    private DerivedObjectRef requireRef(DerivedObjectRef ref) {
        if (ref == null
                || ref.objectId() == null
                || ref.objectId().isBlank()
                || ref.objectId().contains(":")) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        registry.requireRegistered(ref.providerPrefix());
        return ref;
    }

    private static String requireTitle(String title) {
        if (title == null || title.isBlank()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, TITLE_REQUIRED_MESSAGE);
        }
        return title.trim();
    }

    private static void requireTransaction() {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            throw new IllegalStateException("派生知识文档变更必须在事务中执行");
        }
    }

    private boolean isDerived(KnowledgeDocument document) {
        return registry.find(document).isPresent();
    }

    private List<KnowledgeDocument> objectDocuments(Long knowledgeBaseId, DerivedObjectRef ref) {
        return documentRepository
                .findByKnowledgeBaseIdAndSourceKeyStartingWithAndDeletedFalse(
                        knowledgeBaseId, ref.objectPrefix())
                .stream()
                .filter(this::isDerived)
                .toList();
    }

    private List<KnowledgeDocument> allObjectDocuments(DerivedObjectRef ref) {
        return documentRepository
                .findBySourceTypeAndSourceKeyStartingWithAndDeletedFalse(
                        KnowledgeDerivedSourceRegistry.DERIVED_SOURCE_TYPE, ref.objectPrefix())
                .stream()
                .filter(this::isDerived)
                .toList();
    }

    private Map<Long, String> knowledgeBaseNames(Collection<Long> knowledgeBaseIds) {
        return knowledgeBaseRepository.findAllById(knowledgeBaseIds).stream()
                .collect(
                        Collectors.toMap(
                                KnowledgeBase::getId,
                                KnowledgeBase::getName,
                                (left, right) -> left));
    }

    private void audit(
            KnowledgeDocument document, DerivedObjectRef ref, String action, String reason) {
        var changes = new LinkedHashMap<String, Object>();
        changes.put("knowledgeBaseId", document.getKnowledgeBaseId());
        changes.put("providerPrefix", ref.providerPrefix());
        changes.put("objectId", ref.objectId());
        changes.put("sourceKey", document.getSourceKey());
        changes.put("title", document.getTitle());
        changes.put("reason", reason);
        auditLogService.record(
                AUDIT_ENTITY_TYPE, document.getId(), action, JsonUtils.toJsonString(changes));
    }

    /** 修订号取自来源键末段 "r{N}"；ref 为空时按已登记前缀后的末段解析，无法解析时为 0。 */
    private static DerivedDocumentView toView(
            KnowledgeDocument document, String knowledgeBaseName, DerivedObjectRef ref) {
        return new DerivedDocumentView(
                document.getId(),
                document.getKnowledgeBaseId(),
                knowledgeBaseName,
                document.getSourceKey(),
                revisionOf(document.getSourceKey(), ref),
                document.getStatus(),
                document.getErrorMessage(),
                document.getUpdateTime());
    }

    private static int revisionOf(String sourceKey, DerivedObjectRef ref) {
        if (sourceKey == null) {
            return 0;
        }
        var start = ref == null ? sourceKey.lastIndexOf(':') + 1 : ref.objectPrefix().length();
        if (start <= 0
                || start >= sourceKey.length()
                || !sourceKey.startsWith("r", start)
                || (ref != null && !sourceKey.startsWith(ref.objectPrefix()))) {
            return 0;
        }
        try {
            return Integer.parseInt(sourceKey.substring(start + 1));
        } catch (NumberFormatException malformed) {
            return 0;
        }
    }
}
