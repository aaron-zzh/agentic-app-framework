package com.xuejiai.aaf.module.knowledge.vo;

import java.time.LocalDateTime;
import java.util.UUID;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;

import io.swagger.v3.oas.annotations.media.Schema;

/** 本体变更提案后台视图。 */
@Schema(description = "本体变更提案")
public record KnowledgeOntologyProposalVO(
        Long id,
        UUID stableId,
        Long knowledgeBaseId,
        String changeType,
        String targetKind,
        String sourceCode,
        String targetCode,
        String payload,
        String reason,
        String impact,
        Integer baseVersionNo,
        String origin,
        String status,
        UUID resultVersionId,
        String reviewComment,
        Long reviewedBy,
        LocalDateTime reviewedAt,
        String createByType,
        Long createBy,
        LocalDateTime createTime,
        ResourceRefDTO knowledgeBase) {}
