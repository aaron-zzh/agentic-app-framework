/**
 * 工作区界面状态：视图、布局预设、画板与焦点。只存界面状态（每个画板打开的文档 uid、顺序与大小），
 * 文档数据由 TanStack Query 提供。本地持久化，刷新与重新进入时恢复。
 * - 视图：工作区文档注册的视图之一（bento 自由排列、panels 分栏）；为 null 时用文档的默认视图；
 * - 布局预设：决定画板数量与初始排列，两种视图共用；切换预设时画板大小回到预设；
 * - 自由排列中画板的大小：网格列数与行数（BENTO_COLUMNS × BENTO_ROWS 填满工作区），未调整过时按预设。
 *
 * @example
 * const openDoc = useWorkspaceStore((s) => s.openDoc)
 * openDoc(uid) // 打开到焦点画板
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

/** 布局预设：单栏、左右、三栏、上二下三 */
export type WorkspaceLayout = "single" | "split" | "triple" | "twoThree"

/** 工作区文档的视图：自由排列、分栏 */
export type WorkspaceViewKey = "bento" | "panels"

export const WORKSPACE_VIEWS: readonly WorkspaceViewKey[] = ["bento", "panels"]

/** 自由排列的网格：列数与填满工作区高度的行数；画板至少占 MIN_SPAN 列、MIN_SPAN 行 */
export const BENTO_COLUMNS = 6
export const BENTO_ROWS = 6
export const BENTO_MIN_SPAN = 2

export interface BoardSpan {
  cols: number
  rows: number
}

export interface WorkspaceBoard {
  id: string
  /** 打开的文档 uid；为空表示空画板 */
  docUid: string | null
  /** 自由排列中的大小；未调整过时按布局预设 */
  span?: BoardSpan
}

export const MAX_BOARDS = 5

const BOARD_COUNT: Record<WorkspaceLayout, number> = {
  single: 1,
  split: 2,
  triple: 3,
  twoThree: 5
}

/** 各预设在自由排列中的大小，按画板顺序；排满 6 × 6 网格 */
const PRESET_SPANS: Record<WorkspaceLayout, BoardSpan[]> = {
  single: [{ cols: 6, rows: 6 }],
  split: [
    { cols: 3, rows: 6 },
    { cols: 3, rows: 6 }
  ],
  triple: [
    { cols: 2, rows: 6 },
    { cols: 2, rows: 6 },
    { cols: 2, rows: 6 }
  ],
  twoThree: [
    { cols: 3, rows: 3 },
    { cols: 3, rows: 3 },
    { cols: 2, rows: 3 },
    { cols: 2, rows: 3 },
    { cols: 2, rows: 3 }
  ]
}

/** 布局对应的画板数 */
export function boardCountOf(layout: WorkspaceLayout): number {
  return BOARD_COUNT[layout]
}

/** 容纳指定画板数的最小布局 */
export function layoutForCount(count: number): WorkspaceLayout {
  if (count <= 1) return "single"
  if (count === 2) return "split"
  if (count === 3) return "triple"
  return "twoThree"
}

/** 画板在自由排列中的大小：调整过的用自己的，否则按当前布局预设 */
export function spanOf(board: WorkspaceBoard, index: number, layout: WorkspaceLayout): BoardSpan {
  return board.span ?? PRESET_SPANS[layout][index] ?? { cols: BENTO_MIN_SPAN, rows: BENTO_MIN_SPAN }
}

/** 把大小限制在网格内 */
export function clampSpan(span: BoardSpan): BoardSpan {
  const clamp = (value: number, max: number) =>
    Math.max(BENTO_MIN_SPAN, Math.min(max, Math.round(value)))
  return { cols: clamp(span.cols, BENTO_COLUMNS), rows: clamp(span.rows, BENTO_ROWS) }
}

/** 调整画板数：保留已有画板，多出的补空画板，不足的从末尾截断 */
export function resizeBoards(
  boards: WorkspaceBoard[],
  count: number,
  newId: () => string
): WorkspaceBoard[] {
  if (boards.length >= count) return boards.slice(0, count)
  const added = Array.from({ length: count - boards.length }, () => ({ id: newId(), docUid: null }))
  return [...boards, ...added]
}

function newBoardId(): string {
  return `board-${crypto.randomUUID()}`
}

interface WorkspaceState {
  /** 当前视图；null 时用工作区文档的默认视图 */
  view: WorkspaceViewKey | null
  layout: WorkspaceLayout
  boards: WorkspaceBoard[]
  focusedId: string | null
  setView: (view: WorkspaceViewKey) => void
  /** 切换布局，已打开的文档保留在原画板；自由排列中的大小回到预设 */
  setLayout: (layout: WorkspaceLayout) => void
  /** 自由排列中把画板移到另一个画板的位置 */
  moveBoard: (boardId: string, overId: string) => void
  /** 自由排列中调整画板大小（列数、行数） */
  resizeBoard: (boardId: string, span: BoardSpan) => void
  /** 把文档打开到焦点画板（无焦点时用第一个画板） */
  openDoc: (docUid: string) => void
  focus: (boardId: string) => void
  /** 关闭画板，布局收缩到能容纳剩余画板的最小预设；至少保留一个画板 */
  closeBoard: (boardId: string) => void
  /** 所有画板都为空时，在第一个画板打开指定文档 */
  ensureOpened: (docUid: string) => void
}

const initialBoard: WorkspaceBoard = { id: "board-initial", docUid: null }

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      view: null,
      layout: "single",
      boards: [initialBoard],
      focusedId: initialBoard.id,

      setView: (view) => set({ view }),

      setLayout: (layout) =>
        set((state) => {
          const boards = resizeBoards(state.boards, boardCountOf(layout), newBoardId).map(
            ({ span: _span, ...board }) => board
          )
          const focusedId = boards.some((b) => b.id === state.focusedId)
            ? state.focusedId
            : (boards[0]?.id ?? null)
          return { layout, boards, focusedId }
        }),

      moveBoard: (boardId, overId) =>
        set((state) => {
          const from = state.boards.findIndex((b) => b.id === boardId)
          const to = state.boards.findIndex((b) => b.id === overId)
          if (from < 0 || to < 0 || from === to) return {}
          // 先把每个画板的大小定下来，换位置后不随预设变化
          const boards = state.boards.map((b, i) => ({ ...b, span: spanOf(b, i, state.layout) }))
          const [moved] = boards.splice(from, 1)
          if (moved) boards.splice(to, 0, moved)
          return { boards }
        }),

      resizeBoard: (boardId, span) =>
        set((state) => ({
          boards: state.boards.map((b) => (b.id === boardId ? { ...b, span: clampSpan(span) } : b))
        })),

      openDoc: (docUid) =>
        set((state) => {
          const targetId = state.focusedId ?? state.boards[0]?.id
          return {
            boards: state.boards.map((b) => (b.id === targetId ? { ...b, docUid } : b)),
            focusedId: targetId ?? null
          }
        }),

      focus: (boardId) => set({ focusedId: boardId }),

      closeBoard: (boardId) =>
        set((state) => {
          if (state.boards.length <= 1) {
            return { boards: state.boards.map((b) => ({ ...b, docUid: null })) }
          }
          const remaining = state.boards.filter((b) => b.id !== boardId)
          const layout = layoutForCount(remaining.length)
          const boards = resizeBoards(remaining, boardCountOf(layout), newBoardId)
          const focusedId = state.focusedId === boardId ? (boards[0]?.id ?? null) : state.focusedId
          return { layout, boards, focusedId }
        }),

      ensureOpened: (docUid) => {
        const { boards } = get()
        const first = boards[0]
        if (!first || boards.some((b) => b.docUid !== null)) return
        set({
          boards: boards.map((b) => (b.id === first.id ? { ...b, docUid } : b)),
          focusedId: first.id
        })
      }
    }),
    {
      name: "aaf-sdoc-workspace",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        view: state.view,
        layout: state.layout,
        boards: state.boards,
        focusedId: state.focusedId
      })
    }
  )
)
