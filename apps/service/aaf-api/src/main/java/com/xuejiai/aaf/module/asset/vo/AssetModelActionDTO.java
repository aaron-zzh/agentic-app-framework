package com.xuejiai.aaf.module.asset.vo;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

/** EntityDef 单记录动作请求（重新解析、重新同步）。 */
public record AssetModelActionDTO(@NotNull @Positive @Schema(description = "资产 ID") Long id) {}
