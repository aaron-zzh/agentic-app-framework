package com.xuejiai.aaf.module.asset;

import com.xuejiai.aaf.common.exception.ErrorCode;

/** 资产模块错误码，使用 12_000_000 ~ 12_099_999 段。 */
public interface ErrorCodeConstants {
    ErrorCode ASSET_MODEL_PARENT_NOT_FOUND = ErrorCode.of(12_000_000, 400, "父模型不存在或不在当前工作区");
    ErrorCode ASSET_MODEL_PARENT_SELF = ErrorCode.of(12_000_001, 400, "不能把自身设为父模型");
    ErrorCode ASSET_MODEL_PARENT_CYCLE = ErrorCode.of(12_000_002, 400, "不能形成循环引用：所选父模型是当前模型的子孙");
    ErrorCode ASSET_MODEL_MOUNT_NODE_WITHOUT_PARENT =
            ErrorCode.of(12_000_003, 400, "未选父模型不能填写挂载节点");
    ErrorCode ASSET_MODEL_MOUNT_NODE_PARENT_UNPARSED =
            ErrorCode.of(12_000_004, 400, "父模型解析失败，不能填写挂载节点");
    ErrorCode ASSET_MODEL_MOUNT_NODE_INVALID =
            ErrorCode.of(12_000_005, 400, "挂载节点 {0} 不在父模型 {1} 中");
    ErrorCode ASSET_MODEL_HAS_CHILDREN =
            ErrorCode.of(12_000_006, 409, "该模型下还有 {0} 个子模型，请先删除或改挂子模型");
    ErrorCode ASSET_MODEL_FILE_TYPE_UNSUPPORTED =
            ErrorCode.of(12_000_007, 400, "仅支持 .glb 或 .gltf 模型文件");
    ErrorCode ASSET_MODEL_FILE_TOO_LARGE = ErrorCode.of(12_000_008, 400, "模型文件超过大小限制（最大 {0} MB）");
    ErrorCode ASSET_MODEL_FILE_CONTENT_INVALID =
            ErrorCode.of(12_000_009, 400, "文件内容不是有效的 glTF 2.0 模型");
    ErrorCode ASSET_MODEL_VERSION_CONFLICT = ErrorCode.of(12_000_010, 409, "资产已被修改，请刷新后重试");
    ErrorCode ASSET_MODEL_REPLACE_PARSE_FAILED =
            ErrorCode.of(12_000_011, 400, "新模型文件解析失败，已保留原文件：{0}");
    ErrorCode ASSET_MODEL_DERIVED_IN_PROGRESS = ErrorCode.of(12_000_012, 409, "派生文档入库中，请稍后再试");
    ErrorCode ASSET_MODEL_PARENT_DERIVED_IN_PROGRESS =
            ErrorCode.of(12_000_013, 409, "父模型派生文档入库中，请稍后再试");
    ErrorCode ASSET_MODEL_PARENT_VERSION_CONFLICT = ErrorCode.of(12_000_014, 409, "父模型已被修改，请重试");
    ErrorCode ASSET_MODEL_NOT_PARSED = ErrorCode.of(12_000_015, 400, "解析失败的资产不能同步到知识库");
    ErrorCode ASSET_MODEL_DISPLAY_NAME_INVALID = ErrorCode.of(12_000_016, 400, "动画/表情显示名无效：{0}");
}
