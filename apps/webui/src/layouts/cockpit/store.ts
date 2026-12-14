/**
 * 数字座舱外壳界面状态：导航折叠、顶栏收起、导航二级面板、右栏（属性区）、底栏（监控区）、助理、应用列表与入口动画。
 * 只存界面状态；导航折叠、顶栏收起、右栏与底栏开合、是否看过入口动画本地持久化。各区域的拖动尺寸由分区布局另行保存。
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import type { SdocListSection } from "@/features/sdoc/runtime/resolvers"

/** 导航二级面板：列出文档的分区，或设置 */
export type CockpitNavPanel = SdocListSection | "settings"

const NAV_PANELS: ReadonlySet<string> = new Set<CockpitNavPanel>([
  "spaces",
  "recent",
  "tags",
  "favorites",
  "inbox",
  "trash",
  "settings"
])

/** 导航项的键是否对应一个二级面板 */
export function isCockpitNavPanel(key: string): key is CockpitNavPanel {
  return NAV_PANELS.has(key)
}

interface CockpitState {
  navCollapsed: boolean
  topbarCollapsed: boolean
  navPanel: CockpitNavPanel | null
  asideOpen: boolean
  /** 底栏（监控区）是否展开，默认收起；右栏同样默认收起 */
  panelOpen: boolean
  assistantOpen: boolean
  appsOpen: boolean
  entrySeen: boolean
  toggleNav: () => void
  toggleTopbar: () => void
  /** 再次点击同一分区时关闭面板 */
  toggleNavPanel: (panel: CockpitNavPanel) => void
  /** 打开指定面板（已打开时保持打开） */
  openNavPanel: (panel: CockpitNavPanel) => void
  closeNavPanel: () => void
  toggleAside: () => void
  setAsideOpen: (open: boolean) => void
  togglePanel: () => void
  setPanelOpen: (open: boolean) => void
  setAssistantOpen: (open: boolean) => void
  setAppsOpen: (open: boolean) => void
  markEntrySeen: () => void
}

export const useCockpitStore = create<CockpitState>()(
  persist(
    (set) => ({
      navCollapsed: false,
      topbarCollapsed: false,
      navPanel: null,
      // 属性区与监控区默认收起
      asideOpen: false,
      panelOpen: false,
      assistantOpen: false,
      appsOpen: false,
      entrySeen: false,
      toggleNav: () => set((s) => ({ navCollapsed: !s.navCollapsed })),
      toggleTopbar: () => set((s) => ({ topbarCollapsed: !s.topbarCollapsed })),
      toggleNavPanel: (panel) => set((s) => ({ navPanel: s.navPanel === panel ? null : panel })),
      openNavPanel: (panel) => set({ navPanel: panel }),
      closeNavPanel: () => set({ navPanel: null }),
      toggleAside: () => set((s) => ({ asideOpen: !s.asideOpen })),
      setAsideOpen: (open) => set({ asideOpen: open }),
      togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),
      setPanelOpen: (open) => set({ panelOpen: open }),
      setAssistantOpen: (open) => set({ assistantOpen: open }),
      setAppsOpen: (open) => set({ appsOpen: open }),
      markEntrySeen: () => set({ entrySeen: true })
    }),
    {
      name: "aaf-sdoc-cockpit",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        navCollapsed: s.navCollapsed,
        topbarCollapsed: s.topbarCollapsed,
        asideOpen: s.asideOpen,
        panelOpen: s.panelOpen,
        entrySeen: s.entrySeen
      })
    }
  )
)
