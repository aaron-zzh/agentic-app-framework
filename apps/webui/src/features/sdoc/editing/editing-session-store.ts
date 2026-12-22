/**
 * 编辑会话（AAF-144 #14418 先行，AAF-145 扩展）：焦点画板上正在审核或剪辑的界面状态。
 * 只存界面状态，不复制文档数据，不持久化；焦点文档 uid 取自工作区（useFocusedDoc）。
 * - 按文档 uid：当前监控页签（剪辑 / 审核 / 任务）、选中对象（页或句，审核与剪辑页签共用）、审核筛选、
 *   时间修改的撤销栈（只记本会话的剪辑修改）、剪辑视图（缩放、吸附）；
 * - 按画板 id：演示视图登记的时钟句柄与是否处于编辑模式（时间值在时钟自身，不进这里，避免逐帧触发订阅者）。
 * 演示视图订阅本文档的选中对象并定位画板，属性区按选中对象切换内容。
 *
 * @example
 * const selection = useEditingSessionStore((s) => s.selection[docUid] ?? null)
 * const select = useEditingSessionStore((s) => s.select)
 * select(docUid, { kind: "cue", page: 2, cueId: "n3-c1" })
 * const board = useEditingSessionStore((s) => (boardId ? s.boards[boardId] : undefined))
 * board?.clock.seek(12_000)
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"
import type { TimelineClock } from "../sense-ui/core/timeline/clock"
import {
  sameSelection,
  type TimelineEdit,
  type TimelineSelection
} from "../sense-ui/core/timeline/model"

/** 「播放本页」的视图指令（payload: { page }）：焦点画板的演示视图从本页开头播放到本页结尾停住 */
export const PLAY_PAGE_COMMAND = "presentation.play-page"

/** 监控区页签：剪辑（AAF-145）、审核、协作（浏览模式，12-20 修订三）、任务 */
export type MonitorTab = "cut" | "review" | "collab" | "tasks"

/** 选中对象：页或句（页序从 0 起）；与时间线模型同一结构 */
export type EditingSelection = TimelineSelection

/** 审核页卡条的筛选：全部或只看有风险 */
export type ReviewFilter = "all" | "risky"

/** 画板登记的播放状态：时钟句柄、文档与模式 */
export interface BoardPlayback {
  clock: TimelineClock
  docUid: string
  /** 画板处于编辑模式且文档不在垃圾箱 */
  editing: boolean
}

/** 一次时间修改：撤销写回 before，重做写回 after */
export interface TimingEditRecord {
  before: TimelineEdit
  after: TimelineEdit
}

interface UndoStack {
  past: TimingEditRecord[]
  future: TimingEditRecord[]
}

/** 剪辑视图：缩放（px/秒，null 为尚未定，首次显示时取「适合」）与吸附开关 */
export interface CutView {
  pxPerSecond: number | null
  snap: boolean
}

const DEFAULT_CUT_VIEW: CutView = { pxPerSecond: null, snap: true }
const EMPTY_STACK: UndoStack = { past: [], future: [] }
/** 撤销栈上限 */
const UNDO_LIMIT = 100

interface EditingSessionState {
  /** 文档 uid → 用户选过的监控页签；未选过时由监控区按文档决定默认页签 */
  monitorTab: Record<string, MonitorTab>
  /** 文档 uid → 选中对象 */
  selection: Record<string, EditingSelection | null>
  /** 文档 uid → 审核筛选 */
  reviewFilter: Record<string, ReviewFilter>
  /** 选中页时是否自动展开属性区；用户在本会话主动收起后置为 false */
  asideAutoOpen: boolean
  /** 画板 id → 演示视图登记的播放状态 */
  boards: Record<string, BoardPlayback>
  /** 文档 uid → 时间修改的撤销栈 */
  undo: Record<string, UndoStack>
  /** 文档 uid → 剪辑视图 */
  cutView: Record<string, CutView>
  setMonitorTab: (uid: string, tab: MonitorTab) => void
  select: (uid: string, target: EditingSelection | null) => void
  setReviewFilter: (uid: string, filter: ReviewFilter) => void
  disableAsideAutoOpen: () => void
  /** 演示视图登记或更新本画板的播放状态 */
  registerBoard: (boardId: string, playback: BoardPlayback) => void
  /** 卸载时注销；只注销同一个时钟（同一画板换了文档时新登记的不受影响） */
  unregisterBoard: (boardId: string, clock: TimelineClock) => void
  /** 记一次时间修改（清空重做） */
  pushEdit: (uid: string, record: TimingEditRecord) => void
  /** 取出最近一次修改以撤销（移入重做）；没有时为 null */
  takeUndo: (uid: string) => TimingEditRecord | null
  /** 取出最近一次撤销以重做（移回撤销）；没有时为 null */
  takeRedo: (uid: string) => TimingEditRecord | null
  setCutView: (uid: string, patch: Partial<CutView>) => void
}

export const useEditingSessionStore = create<EditingSessionState>()((set, get) => ({
  monitorTab: {},
  selection: {},
  reviewFilter: {},
  asideAutoOpen: true,
  boards: {},
  undo: {},
  cutView: {},
  setMonitorTab: (uid, tab) =>
    set((s) => (s.monitorTab[uid] === tab ? s : { monitorTab: { ...s.monitorTab, [uid]: tab } })),
  select: (uid, target) =>
    set((s) => {
      if (sameSelection(s.selection[uid] ?? null, target)) return s
      return { selection: { ...s.selection, [uid]: target } }
    }),
  setReviewFilter: (uid, filter) =>
    set((s) =>
      s.reviewFilter[uid] === filter ? s : { reviewFilter: { ...s.reviewFilter, [uid]: filter } }
    ),
  disableAsideAutoOpen: () => set((s) => (s.asideAutoOpen ? { asideAutoOpen: false } : s)),
  registerBoard: (boardId, playback) =>
    set((s) => {
      const current = s.boards[boardId]
      if (
        current &&
        current.clock === playback.clock &&
        current.docUid === playback.docUid &&
        current.editing === playback.editing
      ) {
        return s
      }
      return { boards: { ...s.boards, [boardId]: playback } }
    }),
  unregisterBoard: (boardId, clock) =>
    set((s) => {
      if (s.boards[boardId]?.clock !== clock) return s
      const { [boardId]: _removed, ...rest } = s.boards
      return { boards: rest }
    }),
  pushEdit: (uid, record) =>
    set((s) => {
      const stack = s.undo[uid] ?? EMPTY_STACK
      return {
        undo: { ...s.undo, [uid]: { past: [...stack.past, record].slice(-UNDO_LIMIT), future: [] } }
      }
    }),
  takeUndo: (uid) => {
    const stack = get().undo[uid] ?? EMPTY_STACK
    const record = stack.past.at(-1)
    if (!record) return null
    set((s) => ({
      undo: {
        ...s.undo,
        [uid]: { past: stack.past.slice(0, -1), future: [...stack.future, record] }
      }
    }))
    return record
  },
  takeRedo: (uid) => {
    const stack = get().undo[uid] ?? EMPTY_STACK
    const record = stack.future.at(-1)
    if (!record) return null
    set((s) => ({
      undo: {
        ...s.undo,
        [uid]: { past: [...stack.past, record], future: stack.future.slice(0, -1) }
      }
    }))
    return record
  },
  setCutView: (uid, patch) =>
    set((s) => ({
      cutView: { ...s.cutView, [uid]: { ...(s.cutView[uid] ?? DEFAULT_CUT_VIEW), ...patch } }
    }))
}))

/** 文档的剪辑视图（未设置时为默认值） */
export function cutViewOf(state: Pick<EditingSessionState, "cutView">, uid: string): CutView {
  return state.cutView[uid] ?? DEFAULT_CUT_VIEW
}

/** 监控区当前页签：选过且仍可用时为选过的，否则为第一个可用的工作页签（协作不作默认，12-20 修订三） */
export function currentMonitorTab(
  tabs: readonly MonitorTab[],
  picked: MonitorTab | undefined
): MonitorTab {
  if (picked && tabs.includes(picked)) return picked
  return tabs.find((item) => item !== "collab") ?? "tasks"
}
