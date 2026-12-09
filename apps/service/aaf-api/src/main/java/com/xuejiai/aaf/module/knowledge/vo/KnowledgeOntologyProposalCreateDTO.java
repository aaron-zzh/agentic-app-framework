package com.xuejiai.aaf.module.knowledge.vo;

import java.util.Map;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/** 管理员创建本体变更提案；涉及项按编码给出，校验与影响统计由提案服务完成。 */
@Schema(description = "创建本体变更提案")
public record KnowledgeOntologyProposalCreateDTO(
        @NotNull @Positive @Schema(description = "知识库 ID") Long knowledgeBaseId,
        @NotBlank
                @Schema(description = "变更类型：MERGE / RENAME / DELETE / REPARENT / CHANGE_CONSTRAINT")
                String changeType,
        @NotBlank @Schema(description = "对象：ENTITY_TYPE / RELATION_TYPE") String targetKind,
        @NotBlank @Size(max = 48) @Schema(description = "涉及项编码") String sourceCode,
        @Size(max = 48) @Schema(description = "MERGE 目标或 REPARENT 新父类型编码") String targetCode,
        @Schema(description = "变更内容，键见 OntologyChangeApplier.Change") Map<String, Object> payload,
        @NotBlank @Size(max = 1000) @Schema(description = "理由") String reason) {}
