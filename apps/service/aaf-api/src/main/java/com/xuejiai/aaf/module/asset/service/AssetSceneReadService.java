package com.xuejiai.aaf.module.asset.service;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.module.asset.api.AssetSceneApi;
import com.xuejiai.aaf.module.asset.api.SceneManifest;
import com.xuejiai.aaf.module.asset.domain.AssetModel;
import com.xuejiai.aaf.module.asset.domain.AssetModelFormat;
import com.xuejiai.aaf.module.asset.domain.AssetParseStatus;
import com.xuejiai.aaf.module.asset.repository.AssetModelRepository;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;

/**
 * 3D 场景受限读取（D30）：参照 {@link AssetKnowledgeReadService}，但没有知识库读权限这层外部授权，只靠租户范围。
 *
 * <p>授权规则：调用方已登录；资产属于 {@code OrgContext} 当前工作区（当前组织过滤由仓储切面施加，不使用 {@code
 * OrgContext.runIgnoring}）；parse_status = PARSED 且未删除。无当前工作区（含全组织、全工作区上下文）时一律为空。
 */
@Service
@RequiredArgsConstructor
public class AssetSceneReadService implements AssetSceneApi {

    private final AssetModelRepository repository;
    private final FileStoragePort fileStoragePort;

    @Override
    public List<SceneAssetSummary> listParsed() {
        var workspaceId = OrgContext.getCurrentWorkspaceId();
        if (workspaceId == null) {
            return List.of();
        }
        var assets =
                repository.findByWorkspaceIdAndParseStatusAndDeletedFalseOrderByUpdateTimeDesc(
                        workspaceId, AssetParseStatus.PARSED.name());
        var parentIds =
                assets.stream()
                        .map(AssetModel::getParentId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet());
        var parentStableIds =
                parentIds.isEmpty()
                        ? Map.<Long, UUID>of()
                        : repository.findAllById(parentIds).stream()
                                .filter(parent -> workspaceId.equals(parent.getWorkspaceId()))
                                .collect(
                                        Collectors.toMap(
                                                AssetModel::getId,
                                                AssetModel::getStableId,
                                                (left, right) -> left));
        return assets.stream()
                .map(
                        asset ->
                                new SceneAssetSummary(
                                        asset.getStableId(),
                                        asset.getName(),
                                        asset.getParentId() == null
                                                ? null
                                                : parentStableIds.get(asset.getParentId())))
                .toList();
    }

    @Override
    public Optional<SceneManifest> findManifest(UUID stableId) {
        return findScoped(stableId).map(AssetSceneManifestAssembler::assemble);
    }

    @Override
    public Optional<SceneModelFile> openFile(UUID stableId) {
        return findScoped(stableId)
                .map(
                        asset ->
                                new SceneModelFile(
                                        fileStoragePort.openByKey(asset.getFilePath()),
                                        asset.getFileName(),
                                        AssetModelFormat.valueOf(asset.getFormat()).contentType(),
                                        asset.getFileSize() == null ? -1 : asset.getFileSize()));
    }

    private Optional<AssetModel> findScoped(UUID stableId) {
        var workspaceId = OrgContext.getCurrentWorkspaceId();
        if (stableId == null || workspaceId == null) {
            return Optional.empty();
        }
        return repository.findByStableIdAndWorkspaceIdAndParseStatusAndDeletedFalse(
                stableId, workspaceId, AssetParseStatus.PARSED.name());
    }
}
