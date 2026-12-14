/**
 * 工作区界面状态：布局预设、画板与焦点。只存界面状态（每个画板打开的文档 uid），
 * 文档数据由 TanStack Query 提供。本地持久化，刷新与重新进入时恢复。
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

export interface WorkspaceBoard {
  id: string
  /** 打开的文档 uid；为空表示空画板 */
  docUid: string | null
}

export const MAX_BOARDS = 5

const BOARD_COUNT: Record<WorkspaceLayout, number> = {
  single: 1,
  split: 2,
  triple: 3,
  twoThree: 5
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
  layout: WorkspaceLayout
  boards: WorkspaceBoard[]
  focusedId: string | null
  /** 切换布局，已打开的文档保留在原画板 */
  setLayout: (layout: WorkspaceLayout) => void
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
      layout: "single",
      boards: [initialBoard],
      focusedId: initialBoard.id,

      setLayout: (layout) =>
        set((state) => {
          const boards = resizeBoards(state.boards, boardCountOf(layout), newBoardId)
          const focusedId = boards.some((b) => b.id === state.focusedId)
            ? state.focusedId
            : (boards[0]?.id ?? null)
          return { layout, boards, focusedId }
        }),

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
        layout: state.layout,
        boards: state.boards,
        focusedId: state.focusedId
      })
    }
  )
)
