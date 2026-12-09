/**
 * Chatter 全局状态 store
 * 本地优先（Zustand persist → localStorage），远程兜底（/api/context/chatter-config）
 *
 * 策略：
 * 1. 读取：先读 localStorage，命中直接用；未命中则请求后端，写入 localStorage
 * 2. 写入：立即写 localStorage，异步同步到后端（fire-and-forget，失败不阻塞）
 *
 * @author AaronZZH & Kiro
 */

import type { Toolkit } from "@assistant-ui/react"
import { create } from "zustand"
import { persist } from "zustand/middleware"
import type {
  ChatterDropItem,
  ChatterLayout,
  ChatterPageContext,
  ChatterPreset
} from "@/features/chatter/types"
import { request } from "@/lib/api/rest/crud"

/**
 * 页面登记的全局 Chatter 会话：技能锁定 + 独立线程 key + 页面私有 toolkit。
 * toolkit 是前端组件对象，只存内存，不进 persist。
 */
export interface ChatterPageSession {
  agentSkill: string
  threadStorageKey: string
  toolkit?: Toolkit
  /** 锁定会话的工具栏固定标题；登记会话禁用角色与会话切换 */
  title?: string
  /** 页面会话上下文（如当前 3D 资产），随 AG-UI run 的 forwardedProps.pageContext 提交 */
  pageContext?: ChatterPageContext
  /** 空对话欢迎页的建议提问；缺省时使用通用建议 */
  suggestions?: { prompt: string; title?: string; description?: string }[]
}

export interface ChatterPageConfig {
  preset: ChatterPreset
  agentRole?: string
  open: boolean
  /** 页面声明的布局模式，未声明时默认 dialog（浮动） */
  layout?: ChatterLayout
}

interface ChatterStore {
  /** 当前页面 ID */
  currentPageId: string | null
  /** 按 pageId 存储的配置（本地缓存） */
  configs: Record<string, ChatterPageConfig>
  /** 全局 open 状态（dialog 模式） */
  open: boolean
  /** 当前显示模式：dialog=浮窗 panel=嵌入侧边 page=全屏 */
  mode: "dialog" | "panel" | "page"
  /** 页面声明的布局覆盖（panel/dialog），null 表示使用默认 dialog */
  layoutOverride: ChatterLayout | null
  /** 浮动按钮位置（距视口右、底的 px），用户可拖动调整 */
  buttonPos: { right: number; bottom: number }

  setCurrentPage: (pageId: string) => void
  setOpen: (open: boolean) => void
  setMode: (mode: "dialog" | "panel" | "page") => void
  setConfig: (pageId: string, config: Partial<ChatterPageConfig>) => void
  getConfig: (pageId: string) => ChatterPageConfig
  setLayoutOverride: (layout: ChatterLayout | null) => void
  setButtonPos: (pos: { right: number; bottom: number }) => void
  /** 全局 DnD 落下时写入，Chatter 消费后清空 */
  pendingDropItem: ChatterDropItem | null
  setPendingDropItem: (item: ChatterDropItem | null) => void
  /** 当前页面登记的会话（仅内存，partialize 排除），null 表示使用普通助理会话 */
  pageSession: ChatterPageSession | null
  setPageSession: (session: ChatterPageSession | null) => void
}

const DEFAULT_CONFIG: ChatterPageConfig = {
  preset: "ai",
  open: false
}

export const useChatterStore = create<ChatterStore>()(
  persist(
    (set, get) => ({
      currentPageId: null,
      configs: {},
      open: false,
      mode: "dialog",
      layoutOverride: null,
      buttonPos: { right: 20, bottom: 20 },
      pendingDropItem: null,
      pageSession: null,

      setCurrentPage: (pageId) => set({ currentPageId: pageId }),

      setOpen: (open) => {
        set({ open })
        // 同步到当前页面配置
        const { currentPageId } = get()
        if (currentPageId) {
          get().setConfig(currentPageId, { open })
        }
      },

      setMode: (mode) => set({ mode }),

      setConfig: (pageId, config) => {
        set((state) => ({
          configs: {
            ...state.configs,
            [pageId]: { ...DEFAULT_CONFIG, ...state.configs[pageId], ...config }
          }
        }))
        // 异步同步到后端（fire-and-forget）
        syncToRemote(pageId, { ...DEFAULT_CONFIG, ...get().configs[pageId], ...config })
      },

      getConfig: (pageId) => {
        return get().configs[pageId] ?? DEFAULT_CONFIG
      },

      setLayoutOverride: (layout) => set({ layoutOverride: layout }),
      setButtonPos: (pos) => set({ buttonPos: pos }),
      setPendingDropItem: (item) => set({ pendingDropItem: item }),
      setPageSession: (session) => set({ pageSession: session })
    }),
    {
      name: "aaf-chatter-config",
      // 只持久化 configs 和 buttonPos，不持久化 open（每次打开页面默认关闭）与 pageSession（含组件对象）
      partialize: (state) => ({ configs: state.configs, buttonPos: state.buttonPos })
    }
  )
)

/** 异步同步配置到后端（失败静默，不影响本地使用） */
async function syncToRemote(pageId: string, config: ChatterPageConfig): Promise<void> {
  try {
    await request("/context/chatter-config", {
      method: "PUT",
      body: JSON.stringify({ pageId, ...config })
    })
  } catch {
    // 静默失败，本地缓存已更新
  }
}

/** 从后端加载配置（本地无缓存时调用） */
export async function loadRemoteConfig(pageId: string): Promise<ChatterPageConfig | null> {
  try {
    return await request<ChatterPageConfig | null>(
      `/context/chatter-config?pageId=${encodeURIComponent(pageId)}`
    )
  } catch {
    return null
  }
}
