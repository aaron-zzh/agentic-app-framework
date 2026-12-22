/**
 * 时间线的键盘（AAF-145 #14503，见 ui-design.md「键盘」）：只在焦点位于时间线内且不在输入框时生效，不注册全局快捷键。
 * Space 播放 / 暂停；← / →（Shift 加按 1 秒）移动播放头 100 毫秒（焦点在手柄上时由手柄处理）；Home / End 到首尾；
 * ↑ / ↓ 在片段上时换到上 / 下一条轨道里与播放头重叠的片段（只移焦点）；Enter 选中焦点片段；
 * Esc 先清选区再清选中；Ctrl/⌘ + Z 撤销，Ctrl/⌘ + Shift + Z 重做；+ / − 放大缩小，Shift + 0 适合。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { type KeyboardEvent, useCallback, useRef } from "react"
import type { TimelineClock } from "../../core/timeline/clock"

export interface TimelineKeyOptions {
  clock: TimelineClock
  /** 选中焦点所在的片段（按片段 id） */
  onActivateClip: (clipId: string) => void
  /** Esc 第二步：清除选中；返回是否有选中被清除 */
  onClearSelection: () => boolean
  onUndo: () => void
  onRedo: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
}

const CLIP_ID_PREFIX = "timeline-clip-"

/** 相邻轨道里与时刻 t 重叠（或最近）的片段元素 */
function clipInTrack(root: HTMLElement, trackIndex: number, t: number): HTMLElement | null {
  const clips = Array.from(
    root.querySelectorAll<HTMLElement>(`[data-timeline-clip][data-track-index="${trackIndex}"]`)
  )
  let best: HTMLElement | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (const clip of clips) {
    const start = Number(clip.dataset.start)
    const end = Number(clip.dataset.end)
    const distance = t < start ? start - t : t >= end ? t - end : 0
    if (distance < bestDistance) {
      bestDistance = distance
      best = clip
    }
  }
  return best
}

export function useTimelineKeys(options: TimelineKeyOptions) {
  const optionsRef = useRef(options)
  optionsRef.current = options
  return useCallback((event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    if (target.closest("input, textarea, select, [contenteditable='true']")) return
    // 工具栏按钮的 Space / Enter 交给按钮本身
    if ((event.key === " " || event.key === "Enter") && target.closest("button, [role='menuitem']"))
      return
    const { clock, onActivateClip, onClearSelection, onUndo, onRedo, onZoomIn, onZoomOut, onFit } =
      optionsRef.current
    const mod = event.ctrlKey || event.metaKey
    const clipEl = target.closest<HTMLElement>("[data-timeline-clip]")
    const handled = () => event.preventDefault()

    if (mod && (event.key === "z" || event.key === "Z")) {
      handled()
      if (event.shiftKey) onRedo()
      else onUndo()
      return
    }
    if (mod || event.altKey) return

    switch (event.key) {
      case " ":
        handled()
        if (clock.playing) clock.pause()
        else clock.play()
        return
      case "ArrowLeft":
      case "ArrowRight": {
        // 手柄自己处理（会 stopPropagation）；到这里的都移动播放头
        handled()
        const step = (event.shiftKey ? 1000 : 100) * (event.key === "ArrowLeft" ? -1 : 1)
        clock.seek(clock.getTime() + step)
        return
      }
      case "Home":
        handled()
        clock.seek(0)
        return
      case "End":
        handled()
        clock.seek(clock.getDuration())
        return
      case "ArrowUp":
      case "ArrowDown": {
        if (!clipEl) return
        const root = event.currentTarget
        const trackIndex = Number(clipEl.dataset.trackIndex)
        const next = clipInTrack(
          root,
          trackIndex + (event.key === "ArrowUp" ? -1 : 1),
          clock.getTime()
        )
        if (next) {
          handled()
          next.focus()
        }
        return
      }
      case "Enter":
        if (!clipEl) return
        handled()
        onActivateClip(clipEl.id.slice(CLIP_ID_PREFIX.length))
        return
      case "Escape":
        if (clock.getSnapshot().range) {
          handled()
          clock.setRange(null)
          return
        }
        if (onClearSelection()) handled()
        return
      case "+":
      case "=":
        handled()
        onZoomIn()
        return
      case "-":
        handled()
        onZoomOut()
        return
      default:
        if (event.shiftKey && event.code === "Digit0") {
          handled()
          onFit()
        }
    }
  }, [])
}
