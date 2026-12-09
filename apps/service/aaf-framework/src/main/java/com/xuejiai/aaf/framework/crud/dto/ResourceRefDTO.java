package com.xuejiai.aaf.framework.crud.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import io.swagger.v3.oas.annotations.media.Schema;

/** 资源的轻量展示引用，可用于选择器和关联读模型。 */
@Schema(description = "资源轻量引用")
public record ResourceRefDTO(
        @Schema(description = "资源标识") String resource,
        @Schema(description = "记录 ID") Long id,
        @Schema(description = "显示名称") String label,
        @Schema(description = "缩略图或头像地址") String imageUrl,
        @Schema(description = "跨环境稳定标识（可选，仅声明 stable_id 的资源填充）")
                @JsonInclude(JsonInclude.Include.NON_NULL)
                String stableId) {

    public ResourceRefDTO(String resource, Long id, String label, String imageUrl) {
        this(resource, id, label, imageUrl, null);
    }

    public ResourceRefDTO(Long id, String label, String imageUrl) {
        this(null, id, label, imageUrl, null);
    }

    public ResourceRefDTO withResource(String resource) {
        return new ResourceRefDTO(resource, id, label, imageUrl, stableId);
    }

    public ResourceRefDTO withStableId(String stableId) {
        return new ResourceRefDTO(resource, id, label, imageUrl, stableId);
    }
}
