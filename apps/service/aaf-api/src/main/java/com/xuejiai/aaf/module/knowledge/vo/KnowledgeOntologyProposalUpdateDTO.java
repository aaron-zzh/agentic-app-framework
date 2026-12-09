package com.xuejiai.aaf.module.knowledge.vo;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

/** 保存审核意见；仅 PENDING 提案可改，驳回前先经此保存理由。 */
@Schema(description = "更新本体变更提案审核意见")
public record KnowledgeOntologyProposalUpdateDTO(
        @Size(max = 1000) @Schema(description = "审核意见") String reviewComment) {}
