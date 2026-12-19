package com.xuejiai.aaf.module.sdoc.job;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * 一个异步任务（{@code sdoc_job}）。
 *
 * @param id 内部 id
 * @param uid 对外标识
 * @param kind 种类，见 {@link SdocJobKind}
 * @param targetDocId 作用或生成的文档；新建尚未成功时为空
 * @param targetDocUid 同上，文档 uid
 * @param input 按种类的输入
 * @param status 状态，见 {@link SdocJobStatus}
 * @param attempt 第几次执行（用户重试时加一）
 * @param progress 进度 0～100
 * @param step 当前步骤说明
 * @param result 按种类的结果
 * @param report 报告
 * @param failureCode 失败代码
 * @param failureDetail 失败说明
 * @param orgId 组织
 * @param workspaceId 工作区
 * @param ownerId 所有者
 * @param createTime 提交时间
 * @param updateTime 更新时间
 */
public record SdocJobRow(
        long id,
        UUID uid,
        String kind,
        Long targetDocId,
        UUID targetDocUid,
        Map<String, Object> input,
        String status,
        int attempt,
        int progress,
        String step,
        Map<String, Object> result,
        Object report,
        String failureCode,
        String failureDetail,
        Long orgId,
        Long workspaceId,
        long ownerId,
        Instant createTime,
        Instant updateTime) {

    /** 是否已结束（成功、失败或取消）。 */
    public boolean finished() {
        return !SdocJobStatus.PENDING.equals(status) && !SdocJobStatus.RUNNING.equals(status);
    }
}
