package com.xuejiai.aaf.module.knowledge.vo;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

/** EntityDef 单记录动作请求（本体提案、候选、回填，知识库社区重算）。 */
public record KnowledgeOntologyActionDTO(
        @NotNull @Positive @Schema(description = "记录 ID") Long id) {}
