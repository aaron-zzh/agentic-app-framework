package com.xuejiai.aaf.module.knowledge.vo;

import java.time.LocalDateTime;
import java.util.UUID;

import com.xuejiai.aaf.framework.crud.dto.ResourceRefDTO;

import io.swagger.v3.oas.annotations.media.Schema;

/** 本体版本后台视图。 */
@Schema(description = "本体版本")
public record KnowledgeOntologyVersionVO(
        Long id,
        UUID stableId,
        Long knowledgeBaseId,
        Integer versionNo,
        String status,
        String triggerType,
        UUID triggerRefId,
        String snapshotDigest,
        String changeSummary,
        String snapshot,
        LocalDateTime createTime,
        LocalDateTime supersededAt,
        ResourceRefDTO knowledgeBase) {}
