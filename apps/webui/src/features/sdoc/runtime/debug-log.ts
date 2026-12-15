/**
 * 智能文档的调试日志：模块未注册、组件未实现、绑定路径不支持、动作流向等，只在开发模式记录，生产环境为空操作。
 * 由开发模式的调试弹窗（debug/SdocDebugPanel）展示，代替 console 输出。只保留最近的 200 条，不持久化。
 *
 * @example
 * sdocDebug.warn("组件", `组件未实现：${key}`)
 * sdocDebug.info("动作", "subjects select", { value, binding })
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"

export const SDOC_DEBUG_ENABLED = process.env.NODE_ENV === "development"

const MAX_ENTRIES = 200

export type SdocDebugLevel = "info" | "warn"

export interface SdocDebugEntry {
  id: number
  at: number
  level: SdocDebugLevel
  /** 来源分类，如 模块、组件、绑定、动作 */
  source: string
  message: string
  detail?: unknown
}

interface SdocDebugState {
  entries: SdocDebugEntry[]
  clear: () => void
}

export const useSdocDebugStore = create<SdocDebugState>()((set) => ({
  entries: [],
  clear: () => set({ entries: [] })
}))

let nextId = 1

function record(level: SdocDebugLevel, source: string, message: string, detail?: unknown) {
  if (!SDOC_DEBUG_ENABLED) return
  const entry: SdocDebugEntry = { id: nextId++, at: Date.now(), level, source, message, detail }
  useSdocDebugStore.setState((s) => ({ entries: [entry, ...s.entries].slice(0, MAX_ENTRIES) }))
}

export const sdocDebug = {
  info: (source: string, message: string, detail?: unknown) =>
    record("info", source, message, detail),
  warn: (source: string, message: string, detail?: unknown) =>
    record("warn", source, message, detail)
}
