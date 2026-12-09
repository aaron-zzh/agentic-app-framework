package com.xuejiai.aaf.module.ai.role;

import com.fasterxml.jackson.annotation.JsonInclude;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** 角色配置的对话欢迎页建议提问；title、description 为空时不输出。 */
@Schema(description = "欢迎页建议提问")
@JsonInclude(JsonInclude.Include.NON_NULL)
public record RoleWelcomeSuggestion(
        @Schema(description = "点击后发送的提问", requiredMode = Schema.RequiredMode.REQUIRED)
                @NotBlank
                @Size(max = RoleWelcomeSuggestionJson.MAX_PROMPT_LENGTH)
                String prompt,
        @Schema(description = "标题，可选") String title,
        @Schema(description = "说明，可选") String description) {}
