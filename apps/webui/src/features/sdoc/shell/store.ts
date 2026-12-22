/**
 * 数字座舱外壳界面状态：导航折叠、顶栏收起、导航二级面板（打开的目录文档）、右栏（属性区）、底栏（监控区）、助理、应用列表、入口动画与全屏画板。
 * 只存界面状态；导航折叠、顶栏收起、是否看过入口动画本地持久化。右栏与底栏的开合不持久化，每次进入座舱都是关闭的；它们的拖动尺寸由分区布局另行保存。
 * 剪辑编辑请求（clipEditing，AAF-145 12-20 修订）只表达意图，外壳布局据此重置与恢复右栏、底栏。
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

/**
 * 剪辑编辑的外壳请求（AAF-145 12-20 修订）：非空表示焦点画板正在剪辑，外壳展开右栏（宽 260px，修订三）与底栏、底栏高度设为 panelHeight（像素）；
 * 置空表示退出剪辑，外壳恢复进入前的右栏、底栏开合与大小。由 CockpitLayout 经面板句柄应用，进入前的状态快照留在外壳内。
 */
export interface ClipEditingRequest {
  /** 画板 id：只有发起的画板能结束本次请求 */
  boardId: string
  /** 底栏目标高度（像素，未按可用高度收紧） */
  panelHeight: number
}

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
  /** 剪辑编辑的外壳请求；不持久化 */
  clipEditing: ClipEditingRequest | null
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
  /** 进入剪辑或更新底栏目标高度：每次由浏览切到编辑都会重置外壳，不沿用上次剪辑时的手动拖动 */
  startClipEditing: (request: ClipEditingRequest) => void
  /** 结束剪辑（只认发起的画板）：外壳恢复进入前的状态 */
  endClipEditing: (boardId: string) => void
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
      clipEditing: null,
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
      setFullscreenBoard: (boardId) => set({ fullscreenBoard: boardId }),
      startClipEditing: (request) =>
        set((s) =>
          s.clipEditing?.boardId === request.boardId &&
          s.clipEditing.panelHeight === request.panelHeight
            ? s
            : { clipEditing: request }
        ),
      endClipEditing: (boardId) =>
        set((s) => (s.clipEditing?.boardId === boardId ? { clipEditing: null } : s))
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
