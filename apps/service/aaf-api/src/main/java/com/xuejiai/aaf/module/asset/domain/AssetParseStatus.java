package com.xuejiai.aaf.module.asset.domain;

/**
 * 3D 模型解析状态。
 *
 * <p>解析在请求内、写库前完成，资产行写入时只有成功或失败两种状态，没有对外可见的中间状态。
 */
public enum AssetParseStatus {
    /** 解析成功，概要、模型名与节点名可用 */
    PARSED,
    /** 解析失败，原因写入 parse_message；曾解析成功时保留原概要 */
    FAILED
}
