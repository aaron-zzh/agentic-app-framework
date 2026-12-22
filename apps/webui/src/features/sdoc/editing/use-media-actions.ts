/**
 * 剪辑页签与属性区共用的任务提交（AAF-145 #14504，从原时间线面板 TimelinePanel 抽出）：
 * - 起草讲稿（选页 + 要求，TranscriptDraftPopover）、配音与生成数字人（本页或全部页）、重写这一句（单页讲稿任务，要求限定只改这一句）；
 * - 更新配音与数字人：为「配音待更新」的页提交配音，开启数字人时串联数字人（只在确认框确认后调用，12-20 确认）；
 * - 失败任务重试；提交成功 / 失败的 toast 与任务种类名（JOB_KIND_LABELS）。
 * 音色与数字人：课程设定 voice、digitalHumanId 优先，没有时沿用个人默认（useVoiceConfig、useDigitalHumanChoice）。
 * 这里都是老师的手动操作，不带 reviewedOnly（12-20 修订：门控只用于审核台「生成视频」）。
 *
 * @example
 * const media = useMediaActions(cut.review)
 * media.submitMedia("NARRATION", [2])
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback } from "react"
import { toast } from "sonner"
import { useVoiceConfig } from "@/lib/store/voice-config"
import { useRetrySdocJob, useSubmitSdocMedia } from "../data/queries"
import { JOB_KIND_LABELS } from "../import/ImportJobList"
import type { TranscriptScope } from "../presentation/TranscriptDraftPopover"
import { useDigitalHumanChoice } from "../presentation/use-digital-human-choice"
import type { FocusedReview } from "../review/use-review-rows"
import type { SdocMediaKind, SdocMediaRequest } from "../runtime/resolvers"
import { pagesLabel, rewriteCueInstruction } from "./media-text"

export function useMediaActions(review: FocusedReview | null) {
  const submit = useSubmitSdocMedia()
  const { mutate: submitJob } = submit
  const { mutate: retryMutate } = useRetrySdocJob()
  const choice = useDigitalHumanChoice()
  const personalVoice = useVoiceConfig((s) => s.ttsVoice)
  const docUid = review?.doc.uid ?? null
  const course = review?.review.course
  const avatarEnabled = course?.avatarEnabled === true
  const voice = course?.voice ?? (personalVoice || undefined)
  const digitalHumanId = course?.digitalHumanId ?? choice.id ?? undefined

  const send = useCallback(
    (request: Omit<SdocMediaRequest, "target" | "idempotencyKey">, description: string) => {
      if (!docUid) return
      submitJob(
        { ...request, target: docUid, idempotencyKey: crypto.randomUUID() },
        {
          onSuccess: () => toast.success("已加入任务", { description }),
          onError: (error) => toast.error("提交失败", { description: error.message })
        }
      )
    },
    [docUid, submitJob]
  )

  /** 配音或生成数字人：pages 为空时全部页 */
  const submitMedia = useCallback(
    (kind: Extract<SdocMediaKind, "NARRATION" | "AVATAR">, pages?: number[]) => {
      if (kind === "AVATAR" && !digitalHumanId) {
        toast.error("先在课程设定中选择讲解数字人")
        return
      }
      send(
        {
          kind,
          pages,
          // 只选一页是明确要求重做：数字人强制重新生成；全部页时跳过已生成且未过期的页
          force: kind === "AVATAR" && pages?.length === 1 ? true : undefined,
          voice: kind === "NARRATION" ? voice : undefined,
          digitalHumanId: kind === "AVATAR" ? digitalHumanId : undefined
        },
        `${JOB_KIND_LABELS[kind]} · ${pagesLabel(pages)}`
      )
    },
    [send, voice, digitalHumanId]
  )

  /** 起草讲稿：所选页 + 附加要求，用讲解数字人关联的助理写（未选时后端用本人默认助理） */
  const submitTranscript = useCallback(
    ({ scope, instruction }: { scope: TranscriptScope; instruction: string }) =>
      send(
        {
          kind: "TRANSCRIPT",
          pages: scope.pages,
          // 只选一页手动讲稿是明确要求重写：覆盖（可在版本历史找回）；多页时手动页由后端跳过
          force: scope.force ? true : undefined,
          instruction: instruction || undefined,
          digitalHumanId
        },
        `${JOB_KIND_LABELS.TRANSCRIPT} · ${pagesLabel(scope.pages)}${
          scope.skippedManual > 0 ? ` · 跳过 ${scope.skippedManual} 页手动讲稿` : ""
        }`
      ),
    [send, digitalHumanId]
  )

  /** 重写这一句：本页单页讲稿任务，要求限定只改这一句（单页即明确要求，覆盖手动讲稿） */
  const rewriteCue = useCallback(
    (page: number, cueIndex: number, text: string, extra: string) =>
      send(
        {
          kind: "TRANSCRIPT",
          pages: [page],
          force: true,
          instruction: rewriteCueInstruction(cueIndex + 1, text, extra),
          digitalHumanId
        },
        `重写第 ${page + 1} 页第 ${cueIndex + 1} 句`
      ),
    [send, digitalHumanId]
  )

  /** 更新配音与数字人：为所给页配音，开启数字人时串联生成数字人；只在确认框确认后调用 */
  const updateStaleMedia = useCallback(
    (pages: number[]) => {
      if (pages.length === 0) return
      send(
        {
          kind: "NARRATION",
          pages,
          voice,
          next: avatarEnabled ? ["AVATAR"] : undefined,
          digitalHumanId: avatarEnabled ? digitalHumanId : undefined
        },
        `${avatarEnabled ? "配音 → 数字人" : "配音"} · ${pagesLabel(pages)}`
      )
    },
    [send, voice, avatarEnabled, digitalHumanId]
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
    submitMedia,
    submitTranscript,
    rewriteCue,
    updateStaleMedia,
    retryJob,
    submitting: submit.isPending,
    avatarEnabled,
    /** 讲解数字人；没有时数字人操作不可用 */
    digitalHumanId
  }
}
