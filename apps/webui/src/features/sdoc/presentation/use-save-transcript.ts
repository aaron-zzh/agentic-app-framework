/**
 * 配音单元的保存（属性区本页审核与剪辑页签共用，AAF-144 #14418 从原时间线面板抽出）：
 * - withNarrations：把若干配音单元的新 data 合进内容层（纯函数，一次文档写入改多页，如「全部通过」）；
 * - useSaveNarrations：经 useUpdateSdocDocContent 写回，保存冲突由保存 hook 统一提示刷新，其他失败 toast；
 * - useSaveTranscript：手改讲稿——整页配音作废（本地音频一并删除），句子时间回到估算，来源记为手动（保留 inputHash），数字人过期。
 *   审核状态不动：通过绑定讲稿哈希，改稿后自然成为「已改稿，待重新通过」。
 *
 * @example
 * const saveTranscript = useSaveTranscript()
 * saveTranscript({ uid: doc.uid, content, narrationId: page.narration, narration, transcript: draft })
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback } from "react"
import { toast } from "sonner"
import { useUpdateSdocDocContent } from "../data/queries"
import { SdocConflictError } from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import type { ContentLayer, NarrationData } from "../sense-ui/core/model/content.schema"
import { estimateCues } from "../sense-ui/core/timeline/paged-timeline"

/** 把配音单元 id → 新 data 合进内容层；内容层中不存在的单元忽略 */
export function withNarrations(
  content: ContentLayer,
  updates: Readonly<Record<string, NarrationData>>
): ContentLayer {
  const units = { ...content.units }
  for (const [id, data] of Object.entries(updates)) {
    const unit = units[id]
    if (unit) units[id] = { ...unit, data }
  }
  return { ...content, units }
}

/** 手改讲稿后的配音单元：去掉整页音频、音频哈希与「配音待更新」，句子按字数估算，来源记为手动，数字人过期 */
export function manualTranscriptPatch(
  narration: NarrationData,
  transcript: string,
  narrationId: string
): NarrationData {
  const { audio: _audio, audioHash: _audioHash, audioStale: _audioStale, ...rest } = narration
  return {
    ...rest,
    transcript,
    cues: estimateCues(transcript, narrationId),
    timing: "estimated",
    transcriptMeta: { ...narration.transcriptMeta, source: "manual" },
    avatar: narration.avatar ? { ...narration.avatar, stale: true } : undefined
  }
}

interface SaveOptions {
  onSuccess?: () => void
}

/** 写回若干配音单元（一次文档写入） */
export function useSaveNarrations() {
  const update = useUpdateSdocDocContent()
  const { mutate } = update
  const save = useCallback(
    (
      uid: string,
      content: ContentLayer,
      updates: Readonly<Record<string, NarrationData>>,
      options?: SaveOptions
    ) => {
      if (Object.keys(updates).length === 0) return
      mutate(
        { uid, content: withNarrations(content, updates) },
        {
          onSuccess: options?.onSuccess,
          // 保存冲突由保存 hook 提示刷新，这里只提示其他失败
          onError: (error) => {
            if (!(error instanceof SdocConflictError)) {
              toast.error("保存失败", { description: error.message })
            }
          }
        }
      )
    },
    [mutate]
  )
  return { save, isPending: update.isPending }
}

export interface SaveTranscriptArgs {
  uid: string
  content: ContentLayer
  narrationId: string | undefined
  narration: NarrationData | null
  transcript: string
}

/** 保存手改的讲稿；与已存讲稿相同或本页没有配音单元时不写入。返回是否发起了保存 */
export function useSaveTranscript() {
  const { assets } = useSdocRuntime()
  const { save } = useSaveNarrations()
  return useCallback(
    ({ uid, content, narrationId, narration, transcript }: SaveTranscriptArgs): boolean => {
      if (!narrationId || !narration || transcript === narration.transcript) return false
      if (!content.units[narrationId]) return false
      // 本地音频（前端原型）随整页配音作废一并删除
      if (narration.audio?.source === "local") void assets.remove([narration.audio.id])
      save(uid, content, {
        [narrationId]: manualTranscriptPatch(narration, transcript, narrationId)
      })
      return true
    },
    [assets, save]
  )
}
