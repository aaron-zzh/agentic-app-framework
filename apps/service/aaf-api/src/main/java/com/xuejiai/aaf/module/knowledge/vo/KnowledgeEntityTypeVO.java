package com.xuejiai.aaf.module.knowledge.vo;

import java.time.LocalDateTime;
import java.util.UUID;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;

import io.swagger.v3.oas.annotations.media.Schema;

/** 实体类型后台视图。 */
@Schema(description = "本体实体类型")
public record KnowledgeEntityTypeVO(
        Long id,
        UUID stableId,
        Long knowledgeBaseId,
        String code,
        String displayName,
        String definition,
        String parentCode,
        Short depth,
        String source,
        String status,
        String redirectToCode,
        Boolean protectedItem,
        Integer introducedVersionNo,
        Integer changedVersionNo,
        LocalDateTime createTime,
        ResourceRefDTO knowledgeBase) {}
