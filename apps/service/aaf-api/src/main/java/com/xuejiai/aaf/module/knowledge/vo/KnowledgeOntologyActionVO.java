package com.xuejiai.aaf.module.knowledge.vo;

import io.swagger.v3.oas.annotations.media.Schema;

/** 本体后台动作结果：动作执行后的记录状态。 */
@Schema(description = "本体后台动作结果")
public record KnowledgeOntologyActionVO(
        @Schema(description = "记录 ID") Long id, @Schema(description = "执行后状态") String status) {}
