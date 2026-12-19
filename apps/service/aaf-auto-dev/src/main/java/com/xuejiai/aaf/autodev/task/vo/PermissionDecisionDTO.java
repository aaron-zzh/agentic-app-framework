package com.xuejiai.aaf.autodev.task.vo;

import jakarta.validation.constraints.NotBlank;

/**
 * 回应待处理的授权请求。
 *
 * @param optionId 请求提供的某个一次性选项的 ID，不接受「总是」类选项
 */
public record PermissionDecisionDTO(@NotBlank String optionId) {}
