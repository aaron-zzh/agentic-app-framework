/**
 * AI 解读本页的操作（AAF-145 #14506）：全部经现有任务提交（useSubmitSdocMedia）与文档写入（useUpdateSdocDocContent）。
 * - 解读 / 重新解读：提交单页 INSIGHT 任务（不带后续任务与要求）；force 只在覆盖人工修改时传；成功后文档缓存由任务事件失效刷新；
 * - 保存：写解读单元 data，来源记为 manual；删除：去掉解读单元及页 section 的引用；
 * - 重试失败的任务。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback } from "react"
import { toast } from "sonner"
import { useRetrySdocJob, useSubmitSdocMedia, useUpdateSdocDocContent } from "../data/queries"
import { JOB_KIND_LABELS } from "../import/ImportJobList"
import { SdocConflictError } from "../runtime/resolvers"
import type { ContentLayer, PageInsight } from "../sense-ui/core/model/content.schema"
import { withInsightData, withoutInsight } from "./insight"

function toastSaveError(error: Error) {
  // 保存冲突由保存 hook 统一提示刷新
  if (!(error instanceof SdocConflictError)) toast.error("保存失败", { description: error.message })
}

export function useInsightActions(uid: string, content: ContentLayer) {
  const submit = useSubmitSdocMedia()
  const submitJob = submit.mutate
  const update = useUpdateSdocDocContent()
  const updateDoc = update.mutate
  const { mutate: retryMutate } = useRetrySdocJob()

  const generate = useCallback(
    (page: number, force: boolean) =>
      submitJob(
        {
          kind: "INSIGHT",
          target: uid,
          pages: [page],
          force: force || undefined,
          idempotencyKey: crypto.randomUUID()
        },
        {
          onSuccess: () =>
            toast.success("已加入任务", {
              description: `${JOB_KIND_LABELS.INSIGHT} · 第 ${page + 1} 页`
            }),
          onError: (error) => toast.error("提交失败", { description: error.message })
        }
      ),
    [submitJob, uid]
  )

  const save = useCallback(
    (unitId: string, insight: PageInsight, success?: () => void) =>
      updateDoc(
        { uid, content: withInsightData(content, unitId, insight) },
        { onSuccess: success, onError: toastSaveError }
      ),
    [updateDoc, uid, content]
  )

  const remove = useCallback(
    (unitId: string) =>
      updateDoc(
        { uid, content: withoutInsight(content, unitId) },
        { onSuccess: () => toast.success("已删除本页解读"), onError: toastSaveError }
      ),
    [updateDoc, uid, content]
  )

  const retryJob = useCallback(
    (jobUid: string) =>
      retryMutate(jobUid, {
        onSuccess: () => toast.success("已重新加入任务"),
        onError: (error) => toast.error("重试失败", { description: error.message })
      }),
    [retryMutate]
  )

  return {
    generate,
    save,
    remove,
    retryJob,
    submitting: submit.isPending,
    saving: update.isPending
  }
}
