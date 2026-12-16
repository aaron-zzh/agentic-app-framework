/**
 * 数字座舱外壳界面状态：导航折叠、顶栏收起、导航二级面板（打开的目录文档）、右栏（属性区）、底栏（监控区）、助理、应用列表、入口动画与全屏画板。
 * 只存界面状态；导航折叠、顶栏收起、是否看过入口动画本地持久化。右栏与底栏的开合不持久化，每次进入座舱都是关闭的；它们的拖动尺寸由分区布局另行保存。
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

interface CockpitState {
  navCollapsed: boolean
  topbarCollapsed: boolean
  /** 导航二级面板中打开的目录文档 uid */
  navPanel: string | null
  asideOpen: boolean
  /** 底栏（监控区）是否展开，每次进入都是收起；右栏同样 */
  panelOpen: boolean
  assistantOpen: boolean
  appsOpen: boolean
  entrySeen: boolean
  /** 全屏的画板 id：该画板铺满窗口，导航区与其他区域都被盖住；不持久化 */
  fullscreenBoard: string | null
  toggleNav: () => void
  toggleTopbar: () => void
  /** 再次点击同一目录时关闭面板 */
  toggleNavPanel: (dirUid: string) => void
  /** 打开指定目录（已打开时保持打开） */
  openNavPanel: (dirUid: string) => void
  closeNavPanel: () => void
  toggleAside: () => void
  setAsideOpen: (open: boolean) => void
  togglePanel: () => void
  setPanelOpen: (open: boolean) => void
  setAssistantOpen: (open: boolean) => void
  setAppsOpen: (open: boolean) => void
  markEntrySeen: () => void
  setFullscreenBoard: (boardId: string | null) => void
}

export const useCockpitStore = create<CockpitState>()(
  persist(
    (set) => ({
      navCollapsed: false,
      topbarCollapsed: false,
      navPanel: null,
      // 属性区与监控区每次进入都是收起，不持久化
      asideOpen: false,
      panelOpen: false,
      assistantOpen: false,
      appsOpen: false,
      entrySeen: false,
      fullscreenBoard: null,
      toggleNav: () => set((s) => ({ navCollapsed: !s.navCollapsed })),
      toggleTopbar: () => set((s) => ({ topbarCollapsed: !s.topbarCollapsed })),
      toggleNavPanel: (dirUid) => set((s) => ({ navPanel: s.navPanel === dirUid ? null : dirUid })),
      openNavPanel: (dirUid) => set({ navPanel: dirUid }),
      closeNavPanel: () => set({ navPanel: null }),
      toggleAside: () => set((s) => ({ asideOpen: !s.asideOpen })),
      setAsideOpen: (open) => set({ asideOpen: open }),
      togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),
      setPanelOpen: (open) => set({ panelOpen: open }),
      setAssistantOpen: (open) => set({ assistantOpen: open }),
      setAppsOpen: (open) => set({ appsOpen: open }),
      markEntrySeen: () => set({ entrySeen: true }),
      setFullscreenBoard: (boardId) => set({ fullscreenBoard: boardId })
    }),
    {
      name: "aaf-sdoc-cockpit",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        navCollapsed: s.navCollapsed,
        topbarCollapsed: s.topbarCollapsed,
        entrySeen: s.entrySeen
      })
    }
  )
)
