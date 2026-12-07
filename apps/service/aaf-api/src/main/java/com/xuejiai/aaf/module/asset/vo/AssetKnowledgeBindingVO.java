package com.xuejiai.aaf.module.asset.vo;

import java.time.LocalDateTime;

/**
 * 资产在一个知识库中的派生文档绑定。
 *
 * @param stale 该知识库中的派生文档修订落后于资产当前修订（操作者无写权限时未重入库）
 */
public record AssetKnowledgeBindingVO(
        Long knowledgeBaseId,
        String knowledgeBaseName,
        Long documentId,
        Integer status,
        String errorMessage,
        boolean stale,
        LocalDateTime updateTime) {}
