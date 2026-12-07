package com.xuejiai.aaf.module.asset.vo;

import com.xuejiai.aaf.common.model.PageParam;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

/** 3D 模型资产分页查询。 */
@Data
@EqualsAndHashCode(callSuper = true)
@Schema(description = "3D 模型资产分页查询")
public class AssetModelPageDTO extends PageParam {

    private String name;
    private String format;
    private String parseStatus;
    private Long parentId;
}
