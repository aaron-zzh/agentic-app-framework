package com.xuejiai.aaf.module.asset.vo;

import java.util.List;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * 创建 3D 模型资产。
 *
 * @param fileId 已通过模型文件上传端点校验的系统文件 ID
 * @param name 资产名称；为空时取解析得到的模型名
 * @param parentId 父模型 ID；为空表示完整模型
 * @param mountNode 在父模型中的挂载节点名；无父模型时必须为空
 * @param knowledgeBaseIds 同步到的知识库
 */
public record AssetModelCreateDTO(
        @NotNull Long fileId,
        @Size(max = 200) String name,
        @Size(max = 2000) String description,
        List<@Size(max = 50) String> tags,
        Long parentId,
        @Size(max = 100) String mountNode,
        List<Long> knowledgeBaseIds) {}
