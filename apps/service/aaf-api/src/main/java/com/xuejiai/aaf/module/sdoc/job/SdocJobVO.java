package com.xuejiai.aaf.module.sdoc.job;

import java.util.Map;

/**
 * 异步任务（GraphQL {@code SdocJob}）；targetDoc 由控制器按 {@link #targetDocUid()} 解析。
 *
 * @param uid 任务 uid
 * @param kind 种类
 * @param status 状态
 * @param progress 进度 0～100
 * @param step 当前步骤
 * @param input 输入
 * @param result 按种类的结果；导出为 {fileId, url, durationMs, subtitleFileId?, versionNo}；没有时为空
 * @param targetDocUid 结果或追加的文档 uid；没有时为空
 * @param report 报告
 * @param failureMessage 失败原因
 * @param createdAt 提交时间（ISO-8601）
 * @param updatedAt 更新时间（ISO-8601）
 */
public record SdocJobVO(
        String uid,
        String kind,
        String status,
        int progress,
        String step,
        Map<String, Object> input,
        Map<String, Object> result,
        String targetDocUid,
        Object report,
        String failureMessage,
        String createdAt,
        String updatedAt) {

    public static SdocJobVO of(SdocJobRow row) {
        return new SdocJobVO(
                row.uid().toString(),
                row.kind(),
                row.status(),
                row.progress(),
                row.step(),
                row.input() == null ? Map.of() : row.input(),
                row.result(),
                row.targetDocUid() == null ? null : row.targetDocUid().toString(),
                row.report(),
                row.failureDetail(),
                row.createTime() == null ? null : row.createTime().toString(),
                row.updateTime() == null ? null : row.updateTime().toString());
    }
}
