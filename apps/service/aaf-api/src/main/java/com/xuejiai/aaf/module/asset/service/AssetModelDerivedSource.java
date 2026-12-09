package com.xuejiai.aaf.module.asset.service;

import java.io.IOException;
import java.util.Comparator;
import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.framework.engine.knowledge.importer.GltfImporter;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ImportResult;
import com.xuejiai.aaf.framework.engine.meta.runtime.NonRetryableTaskException;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.module.asset.domain.AssetModel;
import com.xuejiai.aaf.module.asset.domain.AssetModelFormat;
import com.xuejiai.aaf.module.asset.domain.AssetParseStatus;
import com.xuejiai.aaf.module.asset.repository.AssetModelRepository;
import com.xuejiai.aaf.module.knowledge.api.KnowledgeDerivedSourceProvider;

import lombok.RequiredArgsConstructor;

/**
 * 资产派生来源：知识库处理来源键 {@code asset-model:{stable_id}:r{N}} 的派生文档时，取资产当前内容生成导入结果。
 *
 * <p>派生文档的组织取知识库（可能是公共知识库），按 stable_id 忽略租户加载资产；来源键只能经派生接口写入，写入前已校验资产与知识库权限。
 * 修订号只决定任务身份与过期判定，内容总是取资产当前状态。
 */
@Component
@RequiredArgsConstructor
public class AssetModelDerivedSource implements KnowledgeDerivedSourceProvider {

    /** 资产派生文档的来源键前缀。 */
    public static final String SOURCE_KEY_PREFIX = "asset-model:";

    private static final String MANAGED_BY = "资产管理";
    private static final String UNAVAILABLE_MESSAGE = "资产不可用";

    private final AssetModelRepository repository;
    private final AssetModelParser parser;

    @Override
    public String sourceKeyPrefix() {
        return SOURCE_KEY_PREFIX;
    }

    @Override
    public String managedBy() {
        return MANAGED_BY;
    }

    /**
     * 生成派生内容：导入器章节（含解析成功的直接子模型组成，部件、材质、动画与表情中文名）+ "模型说明" + 事实证据 assetId。
     *
     * @throws NonRetryableTaskException 来源键无效，或资产不存在、已删除、未解析成功
     */
    @Override
    public ImportResult load(String sourceKey) throws IOException {
        var stableId = stableId(sourceKey);
        var asset =
                OrgContext.runIgnoring(() -> repository.findByStableIdAndDeletedFalse(stableId))
                        .filter(AssetModel::isParsed)
                        .orElseThrow(() -> new NonRetryableTaskException(UNAVAILABLE_MESSAGE));
        var components =
                OrgContext.runIgnoring(
                                () ->
                                        repository.findByParentIdAndParseStatusAndDeletedFalse(
                                                asset.getId(), AssetParseStatus.PARSED.name()))
                        .stream()
                        .filter(child -> child.getModelName() != null)
                        .sorted(
                                Comparator.comparing(AssetModel::getModelName)
                                        .thenComparing(AssetModel::getId))
                        .map(
                                child ->
                                        new GltfImporter.ModelComponent(
                                                child.getModelName(), child.getMountNode()))
                        .toList();
        var imported =
                parser.importDerived(
                        asset.getFilePath(),
                        asset.getFileName(),
                        AssetModelFormat.valueOf(asset.getFormat()),
                        components,
                        asset.getSceneConfig().knowledgeNames());
        return AssetDerivedContent.compose(imported, asset);
    }

    /** 从 "asset-model:{stable_id}:r{N}" 解析 stable_id；格式不符为不可重试失败。 */
    private static UUID stableId(String sourceKey) {
        return parseStableId(sourceKey)
                .orElseThrow(() -> new NonRetryableTaskException("资产派生来源键无效：" + sourceKey));
    }

    /** 从 "asset-model:{stable_id}:r{N}" 解析 stable_id；格式不符时为空。知识库侧读取共用。 */
    static Optional<UUID> parseStableId(String sourceKey) {
        if (sourceKey == null || !sourceKey.startsWith(SOURCE_KEY_PREFIX)) {
            return Optional.empty();
        }
        var rest = sourceKey.substring(SOURCE_KEY_PREFIX.length());
        var separator = rest.indexOf(':');
        try {
            return Optional.of(
                    UUID.fromString(separator < 0 ? rest : rest.substring(0, separator)));
        } catch (IllegalArgumentException malformed) {
            return Optional.empty();
        }
    }
}
