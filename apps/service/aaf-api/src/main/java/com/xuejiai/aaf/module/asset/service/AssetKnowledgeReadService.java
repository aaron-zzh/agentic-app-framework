package com.xuejiai.aaf.module.asset.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.module.asset.domain.AssetModel;
import com.xuejiai.aaf.module.asset.domain.AssetModelFormat;
import com.xuejiai.aaf.module.asset.repository.AssetModelRepository;
import com.xuejiai.aaf.module.asset.vo.AssetKnowledgeProfileVO;
import com.xuejiai.aaf.module.knowledge.api.KnowledgeDerivedDocumentApi;
import com.xuejiai.aaf.module.knowledge.api.KnowledgeDerivedDocumentApi.DerivedDocumentView;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;

/**
 * 知识库侧读取资产：凭知识库读权限预览派生文档对应的资产，不要求资产权限（AC-18、AC-19）。
 *
 * <p>授权由 {@link KnowledgeDerivedDocumentApi#requireReadable}、{@link
 * KnowledgeDerivedDocumentApi#listReadable} 完成（知识库读权限、文档属于该库、来源键前缀与来源类型）；通过后按 stable_id
 * 忽略租户读取资产，支持其他组织用户读公共知识库中的派生文档（m8）。响应只含预览所需字段。
 */
@Service
@RequiredArgsConstructor
public class AssetKnowledgeReadService {

    /** 概要批量接口单次最多文档数 */
    public static final int MAX_PROFILE_BATCH = 200;

    private final KnowledgeDerivedDocumentApi derivedDocumentApi;
    private final AssetModelRepository repository;
    private final FileStoragePort fileStoragePort;

    /** 打开派生文档对应资产的模型文件；无读权限拒绝，文档或资产不存在为 NOT_FOUND。 */
    public AssetModelFileContent openFile(Long knowledgeBaseId, Long documentId) {
        var view =
                derivedDocumentApi.requireReadable(
                        knowledgeBaseId, documentId, AssetModelDerivedSource.SOURCE_KEY_PREFIX);
        var stableId =
                AssetModelDerivedSource.parseStableId(view.sourceKey())
                        .orElseThrow(() -> exception(GlobalErrorCode.NOT_FOUND));
        var asset =
                OrgContext.runIgnoring(() -> repository.findByStableIdAndDeletedFalse(stableId))
                        .orElseThrow(() -> exception(GlobalErrorCode.NOT_FOUND));
        var format = AssetModelFormat.valueOf(asset.getFormat());
        return new AssetModelFileContent(
                fileStoragePort.openByKey(asset.getFilePath()),
                asset.getFileName(),
                format.contentType(),
                asset.getFileSize());
    }

    /** 批量读取概要：只返回可读、属于该库且资产仍存在的文档，按入参顺序；无读权限拒绝。 */
    public List<AssetKnowledgeProfileVO> listProfiles(
            Long knowledgeBaseId, Collection<Long> documentIds) {
        var uniqueIds =
                documentIds == null ? new LinkedHashSet<Long>() : new LinkedHashSet<>(documentIds);
        if (uniqueIds.size() > MAX_PROFILE_BATCH) {
            throw exception(GlobalErrorCode.BAD_REQUEST);
        }
        var views =
                derivedDocumentApi.listReadable(
                        knowledgeBaseId, uniqueIds, AssetModelDerivedSource.SOURCE_KEY_PREFIX);
        if (views.isEmpty()) {
            return List.of();
        }
        var stableIds =
                views.stream()
                        .map(view -> AssetModelDerivedSource.parseStableId(view.sourceKey()))
                        .flatMap(Optional::stream)
                        .collect(Collectors.toCollection(LinkedHashSet::new));
        var assets =
                OrgContext.runIgnoring(() -> repository.findByStableIdInAndDeletedFalse(stableIds))
                        .stream()
                        .collect(
                                Collectors.toMap(
                                        AssetModel::getStableId,
                                        Function.identity(),
                                        (left, right) -> left));
        var viewsById =
                views.stream()
                        .collect(
                                Collectors.toMap(
                                        DerivedDocumentView::documentId,
                                        Function.identity(),
                                        (left, right) -> left));
        return uniqueIds.stream()
                .map(viewsById::get)
                .filter(Objects::nonNull)
                .map(view -> toProfile(view, assets::get))
                .flatMap(Optional::stream)
                .toList();
    }

    private static Optional<AssetKnowledgeProfileVO> toProfile(
            DerivedDocumentView view, Function<UUID, AssetModel> assetOf) {
        return AssetModelDerivedSource.parseStableId(view.sourceKey())
                .map(assetOf)
                .map(
                        asset ->
                                new AssetKnowledgeProfileVO(
                                        view.documentId(),
                                        asset.getStableId(),
                                        asset.getName(),
                                        asset.getFormat(),
                                        asset.getProfile(),
                                        asset.getDisplayNames()));
    }
}
