package com.xuejiai.aaf.module.knowledge.vo;

import java.time.LocalDateTime;
import java.util.UUID;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;

import io.swagger.v3.oas.annotations.media.Schema;

/** 关系类型后台视图。 */
@Schema(description = "本体关系类型")
public record KnowledgeRelationTypeVO(
        Long id,
        UUID stableId,
        Long knowledgeBaseId,
        String code,
        String displayName,
        String definition,
        Boolean allowsEntityObject,
        Boolean allowsLiteralObject,
        Boolean symmetric,
        String inverseDisplayName,
        String subjectTypeCodes,
        String objectTypeCodes,
        String source,
        String status,
        String redirectToCode,
        Integer introducedVersionNo,
        Integer changedVersionNo,
        LocalDateTime createTime,
        ResourceRefDTO knowledgeBase) {}
