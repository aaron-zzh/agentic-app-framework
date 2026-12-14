/**
 * 标签筛选界面状态：导航「标签」面板当前选中的标签，以及从其他页面（如「我的」）发起的打开请求。
 * 只存界面状态，不持久化。
 *
 * @example
 * const openTag = useTagFilterStore((s) => s.openTag)
 * openTag("物理") // 选中标签并请求外壳打开「标签」面板
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"

interface TagFilterState {
  selectedTag: string | null
  /** 每次请求打开「标签」面板时递增，外壳据此打开面板 */
  openRequest: number
  selectTag: (tag: string | null) => void
  openTag: (tag: string) => void
}

export const useTagFilterStore = create<TagFilterState>()((set) => ({
  selectedTag: null,
  openRequest: 0,
  selectTag: (tag) => set({ selectedTag: tag }),
  openTag: (tag) => set((s) => ({ selectedTag: tag, openRequest: s.openRequest + 1 }))
}))
