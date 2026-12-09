package com.xuejiai.aaf.module.knowledge.vo;

import java.time.LocalDateTime;
import java.util.UUID;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;

import io.swagger.v3.oas.annotations.media.Schema;

/** 本体回填后台视图。 */
@Schema(description = "本体回填")
public record KnowledgeOntologyBackfillVO(
        Long id,
        UUID stableId,
        Long knowledgeBaseId,
        UUID targetVersionId,
        Integer targetVersionNo,
        String triggerKey,
        String status,
        Integer attempt,
        String affected,
        String errorMessage,
        LocalDateTime startedAt,
        LocalDateTime finishedAt,
        LocalDateTime createTime,
        ResourceRefDTO knowledgeBase) {}
