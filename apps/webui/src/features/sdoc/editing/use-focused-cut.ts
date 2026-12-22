/**
 * 「剪辑」页签与属性区共用的焦点演示数据（AAF-145 #14503）：在审核数据（useFocusedReview：文档缓存、每页一行、本文档任务）之上，
 * 校验分页视图并编译时间线，取焦点画板登记的时钟与是否处于编辑模式。数据只读文档缓存，不复制到 Zustand。
 *
 * @example
 * const review = useFocusedReview()
 * const cut = useFocusedCut(review)
 * cut?.clock?.seek(0)
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useMemo } from "react"
import type { FocusedReview } from "../review/use-review-rows"
import { type PagedView, pagedViewSchema } from "../sense-ui/core/model/paged-view.schema"
import type { TimelineClock } from "../sense-ui/core/timeline/clock"
import { compilePaged, type PagedTimeline } from "../sense-ui/core/timeline/paged-timeline"
import { useWorkspaceStore } from "../workspace/workspace-store"
import { useEditingSessionStore } from "./editing-session-store"

export interface FocusedCut {
  review: FocusedReview
  view: PagedView
  timeline: PagedTimeline
  /** 焦点画板登记的时钟；画板尚未挂载演示视图时为 null */
  clock: TimelineClock | null
  /** 焦点画板处于编辑模式且文档不在垃圾箱 */
  editable: boolean
  avatarEnabled: boolean
}

/**
 * 焦点画板是否正在编辑该文档：画板登记为编辑模式、登记的文档是它且不在垃圾箱。
 * 不依赖分页视图是否合法，属性区与监控区据此区分浏览与编辑（12-20 修订）。
 */
export function useFocusedEditing(review: FocusedReview | null): boolean {
  const boardId = useWorkspaceStore((s) => s.focusedId)
  const board = useEditingSessionStore((s) => (boardId ? s.boards[boardId] : undefined))
  if (!review || !board || board.docUid !== review.doc.uid) return false
  return board.editing && !review.doc.trashed
}

/** 焦点演示的剪辑数据；不是演示或分页视图不合法时为 null */
export function useFocusedCut(review: FocusedReview | null): FocusedCut | null {
  const boardId = useWorkspaceStore((s) => s.focusedId)
  const board = useEditingSessionStore((s) => (boardId ? s.boards[boardId] : undefined))
  const layouts = review?.doc.layouts
  const view = useMemo(() => {
    const parsed = pagedViewSchema.safeParse(layouts?.paged)
    return parsed.success ? parsed.data : null
  }, [layouts])
  const content = review?.review.content
  const timeline = useMemo(
    () => (view && content ? compilePaged(view, content) : null),
    [view, content]
  )
  if (!review || !view || !timeline) return null
  const playback = board && board.docUid === review.doc.uid ? board : null
  return {
    review,
    view,
    timeline,
    clock: playback?.clock ?? null,
    editable: (playback?.editing ?? false) && !review.doc.trashed,
    avatarEnabled: review.review.course.avatarEnabled === true
  }
}
