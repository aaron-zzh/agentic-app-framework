/**
 * 剪辑的时间修改写入（AAF-145 #14504）：时间线手柄、属性区的停顿与时长输入共用同一条指令。
 * - commit：取指令在文档中的旧值（撤销用）→ 适配器 applyTimelineEdit 得到新的内容层或视图层 → 一次文档写入，一条撤销记录；
 *   只改内容层时走 updateDocContent（版本来源 EDIT），改了视图层（没有讲稿的页的固定时长）时连同视图层走 saveDocSource；
 * - undo / redo：从编辑会话的撤销栈取记录，写回旧值或新值（不再入栈）；
 * - 只写时间数据，不提交任何任务（12-20 确认：花钱的更新只在「更新配音与数字人」确认后提交）。
 * 写入失败时 toast「保存失败」（保存冲突由保存 hook 统一提示刷新），时间线保持原位。
 *
 * @example
 * const edits = useCutEdits(cut)
 * edits.commit({ kind: "set-pause", page: 0, cueId: "n1-c1", valueMs: 800 })
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback } from "react"
import { toast } from "sonner"
import { useSaveSdocDocSource, useUpdateSdocDocContent } from "../data/queries"
import { applyTimelineEdit, currentEdit } from "../presentation/timeline-adapter"
import { SdocConflictError } from "../runtime/resolvers"
import type { TimelineEdit } from "../sense-ui/core/timeline/model"
import { useEditingSessionStore } from "./editing-session-store"
import type { FocusedCut } from "./use-focused-cut"

const EMPTY_STACK = { past: [], future: [] }

function onSaveError(error: Error) {
  if (!(error instanceof SdocConflictError)) {
    toast.error("保存失败", { description: error.message })
  }
}

export function useCutEdits(cut: FocusedCut | null) {
  const updateContent = useUpdateSdocDocContent()
  const saveSource = useSaveSdocDocSource()
  const { mutate: writeContent } = updateContent
  const { mutate: writeSource } = saveSource
  const pushEdit = useEditingSessionStore((s) => s.pushEdit)
  const takeUndo = useEditingSessionStore((s) => s.takeUndo)
  const takeRedo = useEditingSessionStore((s) => s.takeRedo)
  const uid = cut?.review.doc.uid ?? null
  const stack = useEditingSessionStore((s) => (uid ? (s.undo[uid] ?? EMPTY_STACK) : EMPTY_STACK))

  /** 写入一条指令；返回是否发起了写入 */
  const write = useCallback(
    (edit: TimelineEdit): boolean => {
      if (!cut) return false
      const { review, view } = cut
      const change = applyTimelineEdit(review.review.content, view, edit)
      if (!change) return false
      const docUid = review.doc.uid
      if (change.view) {
        writeSource(
          {
            uid: docUid,
            source: {
              content: change.content ?? review.review.content,
              layouts: { ...review.doc.layouts, paged: change.view }
            }
          },
          { onError: onSaveError }
        )
      } else if (change.content) {
        writeContent({ uid: docUid, content: change.content }, { onError: onSaveError })
      }
      return true
    },
    [cut, writeContent, writeSource]
  )

  const commit = useCallback(
    (edit: TimelineEdit) => {
      if (!cut || !uid) return
      const before = currentEdit(cut.review.review.content, cut.view, cut.timeline, edit)
      if (!before || before.valueMs === edit.valueMs) return
      if (write(edit)) pushEdit(uid, { before, after: edit })
    },
    [cut, uid, write, pushEdit]
  )

  const undo = useCallback(() => {
    if (!uid) return
    const record = takeUndo(uid)
    if (record) write(record.before)
  }, [uid, takeUndo, write])

  const redo = useCallback(() => {
    if (!uid) return
    const record = takeRedo(uid)
    if (record) write(record.after)
  }, [uid, takeRedo, write])

  return {
    commit,
    undo,
    redo,
    canUndo: stack.past.length > 0,
    canRedo: stack.future.length > 0,
    saving: updateContent.isPending || saveSource.isPending
  }
}
