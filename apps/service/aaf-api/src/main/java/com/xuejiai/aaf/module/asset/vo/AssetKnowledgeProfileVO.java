package com.xuejiai.aaf.module.asset.vo;

import java.util.UUID;

import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelAssetProfile;
import com.xuejiai.aaf.module.asset.domain.AssetDisplayNames;

/**
 * 知识库卡片：派生文档对应的资产概要，只含预览所需字段。
 *
 * @param format {@code AssetModelFormat} 名称（GLB/GLTF）
 * @param profile 解析概要；资产从未解析成功时为 null
 * @param displayNames 动画与表情中文名，结构同 {@code AssetModelVO.displayNames}
 */
public record AssetKnowledgeProfileVO(
        Long documentId,
        UUID assetStableId,
        String name,
        String format,
        ModelAssetProfile profile,
        AssetDisplayNames displayNames) {}
