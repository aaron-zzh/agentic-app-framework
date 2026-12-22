/**
 * 在指定画板打开文档并指定视图（AAF-148）：视频视图连播到系列中的下一份时，在同一画板打开它并继续用视频视图播放。
 * 打开意图是界面状态（不持久化）：画板按意图选视图，只对意图中的那份文档有效，画板换了别的文档即作废；
 * params 交给该视图读取一次（如从哪个视频开始、是否自动播放），读后清掉。
 *
 * @example
 * const openInBoard = useOpenDocInBoard()
 * openInBoard(boardId, next.uid, { view: "video", params: { autoplay: true } })
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback } from "react"
import { create } from "zustand"
import { useOpenDoc } from "./use-open-doc"
import { useWorkspaceStore } from "./workspace-store"

export interface BoardOpenIntent {
  docUid: string
  view: string
  /** 给该视图的一次性参数 */
  params?: Record<string, unknown>
}

interface BoardOpenIntentState {
  intents: Record<string, BoardOpenIntent>
  set: (boardId: string, intent: BoardOpenIntent) => void
  /** 视图读过参数后清掉，视图键保留 */
  clearParams: (boardId: string) => void
  clear: (boardId: string) => void
}

export const useBoardOpenIntentStore = create<BoardOpenIntentState>()((set) => ({
  intents: {},
  set: (boardId, intent) => set((state) => ({ intents: { ...state.intents, [boardId]: intent } })),
  clearParams: (boardId) =>
    set((state) => {
      const intent = state.intents[boardId]
      if (!intent?.params) return {}
      return { intents: { ...state.intents, [boardId]: { ...intent, params: undefined } } }
    }),
  clear: (boardId) =>
    set((state) => {
      if (!state.intents[boardId]) return {}
      const { [boardId]: _removed, ...rest } = state.intents
      return { intents: rest }
    })
}))

/** 画板当前有效的打开意图：只对意图中的那份文档有效 */
export function useBoardOpenIntent(
  boardId: string | null,
  docUid: string | null
): BoardOpenIntent | null {
  return useBoardOpenIntentStore((state) => {
    const intent = boardId ? state.intents[boardId] : undefined
    return intent && intent.docUid === docUid ? intent : null
  })
}

/** 在指定画板打开文档并指定视图：先把该画板设为焦点，再经 useOpenDoc 打开到焦点画板 */
export function useOpenDocInBoard() {
  const openDoc = useOpenDoc()
  const focus = useWorkspaceStore((s) => s.focus)
  const setIntent = useBoardOpenIntentStore((s) => s.set)
  return useCallback(
    (boardId: string, docUid: string, intent: Omit<BoardOpenIntent, "docUid">) => {
      setIntent(boardId, { docUid, ...intent })
      focus(boardId)
      openDoc(docUid)
    },
    [focus, openDoc, setIntent]
  )
}
