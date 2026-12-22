/**
 * 审核台的操作（AAF-144 #14418）：全部经现有文档写入（useUpdateSdocDocContent）与任务提交（useSubmitSdocMedia）。
 * - 通过 / 撤销通过 / 全部通过：写配音单元 data.review（通过绑定当前讲稿哈希），一次文档写入；
 * - 按要求重写：单页讲稿任务（force 覆盖手动讲稿，可在版本历史找回）；
 * - 生成 / 重试 / 确认大纲：确认即写 outline.status = approved 并提交全部页的讲稿任务（12-20 确认）；
 * - 生成视频：为已通过且未生成的页提交配音（reviewedOnly，后端只处理审核通过的页），next 串联导出，开启数字人时先串数字人（#14419，12-20 修订）；
 * - 保存课程设定与大纲：写内容根 data.course、data.outline；
 * - 播放本页：向焦点画板投递 presentation.play-page。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback } from "react"
import { toast } from "sonner"
import { useAuthStore } from "@/lib/store/auth-store"
import { useRetrySdocJob, useSubmitSdocMedia, useUpdateSdocDocContent } from "../data/queries"
import { PLAY_PAGE_COMMAND } from "../editing/editing-session-store"
import { JOB_KIND_LABELS } from "../import/ImportJobList"
import { approvePatch, transcriptHash } from "../presentation/review"
import { useSaveNarrations } from "../presentation/use-save-transcript"
import { SdocConflictError, type SdocMediaRequest } from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import type {
  ContentLayer,
  CourseOutline,
  CourseSettings,
  NarrationData
} from "../sense-ui/core/model/content.schema"
import type { ReviewDoc, ReviewRow } from "./review-rows"

/** 通过人：用户 id 为数字串时按数字写入（与后端一致），否则原样 */
function reviewerOf(id: string | undefined): number | string {
  if (!id) return 0
  return /^\d+$/.test(id) ? Number(id) : id
}

/** 改内容根 section 的 data（课程设定、大纲） */
function withRootData(content: ContentLayer, patch: Record<string, unknown>): ContentLayer {
  const root = content.units[content.root]
  if (!root) return content
  return {
    ...content,
    units: { ...content.units, [content.root]: { ...root, data: { ...root.data, ...patch } } }
  }
}

function toastSubmitError(error: Error) {
  toast.error("提交失败", { description: error.message })
}

export function useReviewActions(review: ReviewDoc) {
  const { commands } = useSdocRuntime()
  const userId = useAuthStore((s) => s.user?.id)
  const { save: saveNarrations, isPending: savingNarrations } = useSaveNarrations()
  const update = useUpdateSdocDocContent()
  const updateDoc = update.mutate
  const submit = useSubmitSdocMedia()
  const submitJob = submit.mutate
  const { mutate: retryMutate } = useRetrySdocJob()
  const { uid, content, course } = review

  const writeRoot = useCallback(
    (patch: Record<string, unknown>, success?: () => void) =>
      updateDoc(
        { uid, content: withRootData(content, patch) },
        {
          onSuccess: success,
          onError: (error) => {
            if (!(error instanceof SdocConflictError)) {
              toast.error("保存失败", { description: error.message })
            }
          }
        }
      ),
    [updateDoc, uid, content]
  )

  const submitMedia = useCallback(
    (
      request: Omit<SdocMediaRequest, "target" | "idempotencyKey">,
      description: string,
      success?: () => void
    ) =>
      submitJob(
        { ...request, target: uid, idempotencyKey: crypto.randomUUID() },
        {
          onSuccess: () => {
            toast.success("已加入任务", { description })
            success?.()
          },
          onError: toastSubmitError
        }
      ),
    [submitJob, uid]
  )

  /** 把若干行的审核状态写为通过（各自绑定当前讲稿哈希），一次文档写入 */
  const approveRows = useCallback(
    async (rows: readonly ReviewRow[], success?: () => void) => {
      const now = new Date()
      const updates: Record<string, NarrationData> = {}
      for (const row of rows) {
        if (!row.narrationId || !row.narration || !row.hasTranscript) continue
        const hash = await transcriptHash(row.transcript)
        updates[row.narrationId] = {
          ...row.narration,
          review: approvePatch(hash, reviewerOf(userId), now)
        }
      }
      saveNarrations(uid, content, updates, { onSuccess: success })
    },
    [saveNarrations, uid, content, userId]
  )

  const approve = useCallback((row: ReviewRow) => approveRows([row]), [approveRows])

  const approveAll = useCallback(
    (rows: readonly ReviewRow[]) =>
      approveRows(rows, () => toast.success(`已通过 ${rows.length} 页`)),
    [approveRows]
  )

  /** 撤销通过：写回 pending（去掉通过人、时间与哈希） */
  const revoke = useCallback(
    (row: ReviewRow) => {
      if (!row.narrationId || !row.narration) return
      saveNarrations(uid, content, {
        [row.narrationId]: { ...row.narration, review: { status: "pending" } }
      })
    },
    [saveNarrations, uid, content]
  )

  const rewrite = useCallback(
    (row: ReviewRow, instruction: string, success?: () => void) =>
      submitMedia(
        {
          kind: "TRANSCRIPT",
          pages: [row.index],
          // 单页即明确要求重写：覆盖手动讲稿（可在版本历史找回）
          force: true,
          instruction: instruction.trim() || undefined,
          digitalHumanId: course.digitalHumanId
        },
        `${JOB_KIND_LABELS.TRANSCRIPT} · 第 ${row.index + 1} 页`,
        success
      ),
    [submitMedia, course.digitalHumanId]
  )

  const generateOutline = useCallback(
    () => submitMedia({ kind: "OUTLINE" }, JOB_KIND_LABELS.OUTLINE),
    [submitMedia]
  )

  const retryJob = useCallback(
    (jobUid: string) =>
      retryMutate(jobUid, {
        onSuccess: () => toast.success("已重新加入任务"),
        onError: (error) => toast.error("重试失败", { description: error.message })
      }),
    [retryMutate]
  )

  /** 确认大纲：置 approved 后按大纲起草全部页讲稿（手动修改过的页由后端跳过，不覆盖） */
  const confirmOutline = useCallback(() => {
    if (!review.outline) return
    writeRoot({ outline: { ...review.outline, status: "approved" } }, () =>
      submitMedia(
        { kind: "TRANSCRIPT", digitalHumanId: course.digitalHumanId },
        "大纲已确认，开始起草讲稿 · 全部页"
      )
    )
  }, [review.outline, writeRoot, submitMedia, course.digitalHumanId])

  const avatarEnabled = course.avatarEnabled === true
  /**
   * 生成视频：为所给页配音，成功后串联导出视频；课程设定开启数字人（avatarEnabled）时先串联生成数字人
   * （#14419，音色与数字人取课程设定，导出叠加数字人随 avatarEnabled）。带 reviewedOnly：批量生成只处理审核通过的页（12-20 修订）。
   */
  const generateCourse = useCallback(
    (pages: number[]) =>
      submitMedia(
        {
          kind: "NARRATION",
          pages,
          next: avatarEnabled ? ["AVATAR", "EXPORT"] : ["EXPORT"],
          digitalHumanId: avatarEnabled ? course.digitalHumanId : undefined,
          reviewedOnly: true
        },
        `${avatarEnabled ? "配音 → 数字人 → 导出" : "配音 → 导出"} · ${pages.length} 页`
      ),
    [submitMedia, avatarEnabled, course.digitalHumanId]
  )

  const saveCourse = useCallback(
    (next: CourseSettings) => writeRoot({ course: next }, () => toast.success("已保存课程设定")),
    [writeRoot]
  )

  const saveOutline = useCallback(
    (next: CourseOutline) => writeRoot({ outline: next }),
    [writeRoot]
  )

  const playPage = useCallback(
    (page: number) =>
      commands.dispatch({
        target: { kind: "focused" },
        type: PLAY_PAGE_COMMAND,
        payload: { page }
      }),
    [commands]
  )

  return {
    approve,
    approveAll,
    revoke,
    rewrite,
    generateOutline,
    retryJob,
    confirmOutline,
    generateCourse,
    saveCourse,
    saveOutline,
    playPage,
    saving: savingNarrations || update.isPending,
    submitting: submit.isPending
  }
}
