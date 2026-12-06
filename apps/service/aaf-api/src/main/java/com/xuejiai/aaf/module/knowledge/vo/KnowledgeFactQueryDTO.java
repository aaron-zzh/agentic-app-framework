package com.xuejiai.aaf.module.knowledge.vo;

import java.util.Set;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

/** 按实体类型与关系类型查询知识库当前事实。 */
@Schema(description = "知识库事实查询")
public record KnowledgeFactQueryDTO(
        @Schema(description = "实体类型编码，匹配主体或客体；多个取并集") @Size(max = 50)
                Set<@Size(max = 48) String> entityTypes,
        @Schema(description = "关系类型编码；多个取并集") @Size(max = 50)
                Set<@Size(max = 48) String> relationTypes,
        @Schema(description = "实体类型是否包含子类型，缺省 true") Boolean includeSubtypes,
        @Schema(description = "关键词，模糊匹配实体名称、关系写法与字面值") @Size(max = 200) String keyword,
        @Schema(description = "每页条数，1-100，缺省 20") @Min(1) @Max(100) Integer limit,
        @Schema(description = "上一页返回的 nextCursor") @Size(max = 64) String cursor) {

    public Set<String> effectiveEntityTypes() {
        return entityTypes == null ? Set.of() : Set.copyOf(entityTypes);
    }

    public Set<String> effectiveRelationTypes() {
        return relationTypes == null ? Set.of() : Set.copyOf(relationTypes);
    }

    public boolean effectiveIncludeSubtypes() {
        return includeSubtypes == null || includeSubtypes;
    }

    public int effectiveLimit() {
        return limit == null ? 20 : limit;
    }
}
