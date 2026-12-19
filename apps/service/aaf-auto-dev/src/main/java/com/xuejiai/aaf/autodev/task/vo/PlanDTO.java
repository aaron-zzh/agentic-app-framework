package com.xuejiai.aaf.autodev.task.vo;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 提交需求，由规划任务拆成若干草稿任务。
 *
 * @param title 需求的简短标题
 * @param requirement 需求的完整描述
 */
public record PlanDTO(
        @NotBlank @Size(max = 200) String title, @NotBlank @Size(max = 20000) String requirement) {}
