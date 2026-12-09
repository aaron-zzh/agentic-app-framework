package com.xuejiai.aaf.module.knowledge.vo;

import java.time.LocalDateTime;
import java.util.UUID;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;

import io.swagger.v3.oas.annotations.media.Schema;

/** 本体候选后台视图。 */
@Schema(description = "本体候选")
public record KnowledgeOntologyCandidateVO(
        Long id,
        UUID stableId,
        Long knowledgeBaseId,
        String kind,
        String normalizedName,
        String displayName,
        String codeSuggestion,
        String definition,
        String parentTypeCode,
        String status,
        String targetCode,
        String suspectTargetCode,
        String blockedReason,
        Long occurrenceCount,
        Long documentCount,
        Long reviewedBy,
        String reviewComment,
        LocalDateTime createTime,
        LocalDateTime updateTime,
        ResourceRefDTO knowledgeBase) {}
