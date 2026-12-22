/**
 * 监控区当前页签（AAF-145，见 ui-design.md「适用范围」与「12-20 修订」）：监控区与属性区共用。
 * 可用页签：
 * - 焦点画板正在编辑演示（编辑模式、不在垃圾箱）：剪辑（时间线，分页视图合法时）、审核、任务；
 * - 其他（含浏览演示）：有焦点文档时为协作、任务（12-20 修订三），否则只有任务。多页预览在画板上（12-20 修订）。
 * 默认页签按顺序取第一条成立的：本会话里用户为该文档选过的页签（仍可用时）→ 第一个可用的工作页签（剪辑 → 审核 → 任务）；
 * 协作页签只在用户选过时成为当前页签，不作默认。
 *
 * @example
 * const { tab, tabs, editing } = useMonitorTab(review, cut, docUid)
 *
 * @author AaronZZH & Kiro
 */

"use client"

import type { FocusedReview } from "../review/use-review-rows"
import { currentMonitorTab, type MonitorTab, useEditingSessionStore } from "./editing-session-store"
import { type FocusedCut, useFocusedEditing } from "./use-focused-cut"

export function availableTabs(
  review: FocusedReview | null,
  cut: FocusedCut | null,
  editing: boolean,
  hasDoc: boolean
): MonitorTab[] {
  if (!review || !editing) return hasDoc ? ["collab", "tasks"] : ["tasks"]
  const tabs: MonitorTab[] = []
  if (cut) tabs.push("cut")
  tabs.push("review", "tasks")
  return tabs
}

/**
 * docUid：焦点文档 uid（不是演示时也有，用于记下协作页签的选择）；不传时取演示的 uid
 */
export function useMonitorTab(
  review: FocusedReview | null,
  cut: FocusedCut | null,
  docUid?: string | null
) {
  const uid = review?.doc.uid ?? docUid ?? null
  const picked = useEditingSessionStore((s) => (uid ? s.monitorTab[uid] : undefined))
  const editing = useFocusedEditing(review)
  const tabs = availableTabs(review, cut, editing, uid !== null)
  return { tab: currentMonitorTab(tabs, picked), tabs, editing, uid }
}
