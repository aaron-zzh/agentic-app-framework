package com.xuejiai.aaf.module.knowledge.vo;

import java.time.LocalDateTime;
import java.util.UUID;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;

import io.swagger.v3.oas.annotations.media.Schema;

/** 实体后台视图。 */
@Schema(description = "知识库实体")
public record KnowledgeEntityRowVO(
        Long id,
        UUID stableId,
        Long knowledgeBaseId,
        String canonicalName,
        Long entityTypeId,
        String entityTypeCode,
        String entityTypeName,
        String description,
        String reviewStatus,
        LocalDateTime createTime,
        LocalDateTime updateTime,
        ResourceRefDTO knowledgeBase) {}
