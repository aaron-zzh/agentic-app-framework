/**
 * 演示的当前页（界面状态）：分页视图播放或翻页时按文档 uid 记下当前页序（从 0 开始），
 * 导入窗口追加时据此把新页插在当前页之后。只存界面状态，不持久化；同一文档开在多个画板时取最后翻动的那个。
 *
 * @example
 * const pageOf = useCurrentPageStore((s) => s.pageOf)
 * pageOf(doc.uid) // 2 表示第 3 页；没打开过为 undefined
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"

interface CurrentPageState {
  pages: Record<string, number>
  setPage: (uid: string, index: number) => void
  pageOf: (uid: string) => number | undefined
}

export const useCurrentPageStore = create<CurrentPageState>()((set, get) => ({
  pages: {},
  setPage: (uid, index) =>
    set((s) => (s.pages[uid] === index ? s : { pages: { ...s.pages, [uid]: index } })),
  pageOf: (uid) => get().pages[uid]
}))
