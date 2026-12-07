package com.xuejiai.aaf.module.asset.vo;

import java.util.List;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * 更新 3D 模型资产。
 *
 * <p>除 parentId、mountNode 外字段可空：null 表示不改；knowledgeBaseIds 非 null 时为完整目标集合。 parentId、mountNode
 * 按提交值整体生效（null 即设为完整模型或清空挂载节点），EntityDef 表单总是提交这两个字段。
 *
 * @param expectedVersion 读取时的乐观锁版本（实体引擎按详情 version 回传）
 */
public record AssetModelUpdateDTO(
        @NotNull Integer expectedVersion,
        Long fileId,
        @Size(max = 200) String name,
        @Size(max = 2000) String description,
        List<@Size(max = 50) String> tags,
        Long parentId,
        @Size(max = 100) String mountNode,
        List<Long> knowledgeBaseIds) {}
