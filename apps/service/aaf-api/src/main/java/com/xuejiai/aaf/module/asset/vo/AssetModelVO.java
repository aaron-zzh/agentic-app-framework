package com.xuejiai.aaf.module.asset.vo;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelAssetProfile;
import com.xuejiai.aaf.module.asset.domain.AssetSceneConfig;

/**
 * 3D 模型资产视图。
 *
 * <p>partCount、materialCount、animationCount、boneCount 从 profile 展开供列表列使用。parentName 来自同页父模型批量查询；
 * mountNodeValid 为挂载节点是否属于父模型当前节点名，无挂载节点时为 null。knowledgeBaseIds、knowledgeBindings 仅详情填写。
 * 模型名与节点名不对外返回。
 *
 * <p>file、parent、knowledgeBases 是 EntityDef 表单字段的回显值，仅详情填写：表单按原值回传，省略 parentId 会被视为清空父模型。
 *
 * @param file 当前模型文件，供上传字段回显；回传相同 fileId 视为未换文件
 * @param parent 父模型关系字段回显（id、名称），无父模型为 null
 * @param knowledgeBases 绑定知识库关系字段回显（id、名称），与 knowledgeBaseIds 同序
 * @param syncStatus 全部绑定的同步状态汇总，取值见 {@link AssetSyncStatus}（字典 {@code asset_sync_status}）
 * @param warnings 写操作结果的提示（如因无写权限未重入库的知识库，D13）；只在创建、更新与动作的响应中出现，读取时为 null
 * @param sceneConfig 3D 场景配置（AAF-133 D22）：parts、materials、animations、expressions
 *     四组按解析结果每个原名一项，中文名缺失的回退原名；另含可选的 suppliers、assemblies
 */
public record AssetModelVO(
        Long id,
        UUID stableId,
        Integer version,
        String name,
        String description,
        List<String> tags,
        String fileName,
        String format,
        Long fileSize,
        String contentHash,
        AssetModelFileVO file,
        ModelAssetProfile profile,
        AssetSceneConfig sceneConfig,
        Integer partCount,
        Integer materialCount,
        Integer animationCount,
        Integer boneCount,
        String parseStatus,
        String parseMessage,
        Integer derivedRevision,
        Long parentId,
        String parentName,
        ResourceRefDTO parent,
        String mountNode,
        Boolean mountNodeValid,
        String syncStatus,
        List<Long> knowledgeBaseIds,
        List<ResourceRefDTO> knowledgeBases,
        List<AssetKnowledgeBindingVO> knowledgeBindings,
        List<String> warnings,
        LocalDateTime createTime,
        LocalDateTime updateTime) {}
