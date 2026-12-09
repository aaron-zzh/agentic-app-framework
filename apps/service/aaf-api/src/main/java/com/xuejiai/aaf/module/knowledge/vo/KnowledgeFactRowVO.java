package com.xuejiai.aaf.module.knowledge.vo;

import java.time.LocalDateTime;
import java.util.UUID;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;

import io.swagger.v3.oas.annotations.media.Schema;

/** 事实后台视图。 */
@Schema(description = "知识库事实")
public record KnowledgeFactRowVO(
        Long id,
        UUID stableId,
        Long knowledgeBaseId,
        String subjectName,
        Long subjectTypeId,
        String subjectTypeName,
        Long relationTypeId,
        String relationCode,
        String relationName,
        String predicateText,
        String classification,
        String objectKind,
        String objectDisplay,
        Long objectTypeId,
        String objectTypeName,
        Double confidence,
        @Schema(description = "是否当前有效（存在有效断言）") Boolean isCurrent,
        LocalDateTime createTime,
        ResourceRefDTO knowledgeBase) {}
