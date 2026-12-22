/**
 * 多页预览的显示方式（AAF-145 12-20 修订三）：个人界面偏好，存 localStorage，所有播放器共用。
 * - 嵌入（embed，默认）：预览排在舞台下方，舞台随之缩小，不自动隐藏；
 * - 浮层（overlay）：预览盖在舞台底部，播放时隐藏，指针离开数秒后自动隐藏。
 * 只存界面偏好，不存文档数据；读不到或值不认识时取默认（嵌入）。
 *
 * @example
 * const [mode, setMode] = useRailMode()
 * setMode("overlay")
 *
 * @author AaronZZH & Kiro
 */

import { useCallback, useSyncExternalStore } from "react"

export type RailMode = "embed" | "overlay"

/** localStorage 键 */
export const RAIL_MODE_KEY = "aaf-sdoc-page-rail-mode"

/** 存储值 → 显示方式：只认 "overlay"，其余（含空）为默认的嵌入 */
export function parseRailMode(value: string | null | undefined): RailMode {
  return value === "overlay" ? "overlay" : "embed"
}

const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  // 其他标签页改了偏好时同步
  const onStorage = (event: StorageEvent) => {
    if (event.key === RAIL_MODE_KEY) listener()
  }
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", onStorage)
  }
}

function readMode(): RailMode {
  try {
    return parseRailMode(window.localStorage.getItem(RAIL_MODE_KEY))
  } catch {
    // 隐私模式等不可用时用默认
    return "embed"
  }
}

function serverMode(): RailMode {
  return "embed"
}

/** 多页预览的显示方式与修改函数（修改即写入 localStorage 并通知所有播放器） */
export function useRailMode(): [RailMode, (mode: RailMode) => void] {
  const mode = useSyncExternalStore(subscribe, readMode, serverMode)
  const setMode = useCallback((next: RailMode) => {
    try {
      window.localStorage.setItem(RAIL_MODE_KEY, next)
    } catch {
      // 写不进（隐私模式等）时保持原样，不影响播放
    }
    for (const listener of listeners) listener()
  }, [])
  return [mode, setMode]
}
