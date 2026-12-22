/**
 * 裁剪手柄的拖动与键盘微调（AAF-145 #14503，吸附与键盘微调移植自 Kokonut UI Clip Trimmer，MIT）：
 * - 按下手柄后在 window 上跟踪指针，把指针时刻换成手柄值（位置 - 锚点，截到范围内），按需吸附整秒与句边界，
 *   拖动中经 onPreview 交给宿主预览（不写文档）；松开时值有变化才 onCommit 一次（一条撤销记录），随后清除预览；
 * - 吸附开关可由 Alt 临时反转；吸上时经 onSnapGuide 给出参考线时刻；
 * - 键盘：← / → 100 毫秒，Shift 加按 1 秒；连续按键先预览，停手 500 毫秒或失焦后提交一次；Esc 取消。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState
} from "react"
import { type ClipHandle, type TimelineEdit, withEditValue } from "../../core/timeline/model"
import { snapTime } from "../../core/timeline/snap"

/** 手柄的稳定键：同一条指令目标（页 / 句）在重新投影后仍是同一个手柄 */
export function handleKey(handle: ClipHandle): string {
  const edit = handle.edit
  return edit.kind === "set-pause" ? `pause:${edit.page}:${edit.cueId}` : `tail:${edit.page}`
}

const KEY_COMMIT_IDLE_MS = 500

export interface ClipDragOptions {
  pxPerSecond: number
  snapEnabled: boolean
  /** 指针 clientX → 全片时刻 */
  timeAt: (clientX: number) => number
  /** 手柄的离散吸附点（句边界） */
  snapPoints: (handle: ClipHandle) => readonly number[]
  onPreview: (edit: TimelineEdit | null) => void
  onCommit: (edit: TimelineEdit) => void
  onSnapGuide: (ms: number | null) => void
}

export interface ClipDragState {
  key: string
  handle: ClipHandle
  valueMs: number
}

function clampValue(handle: ClipHandle, valueMs: number): number {
  return Math.round(Math.min(Math.max(valueMs, handle.minMs), handle.maxMs))
}

export function useClipDrag(options: ClipDragOptions) {
  const [drag, setDrag] = useState<ClipDragState | null>(null)
  const optionsRef = useRef(options)
  optionsRef.current = options
  const keyTimer = useRef<number | null>(null)
  const keyDrag = useRef<ClipDragState | null>(null)

  const finish = useCallback((state: ClipDragState | null, commit: boolean) => {
    const { onCommit, onPreview, onSnapGuide } = optionsRef.current
    if (commit && state && state.valueMs !== state.handle.edit.valueMs) {
      onCommit(withEditValue(state.handle.edit, state.valueMs))
    }
    onPreview(null)
    onSnapGuide(null)
    setDrag(null)
  }, [])

  const update = useCallback((handle: ClipHandle, valueMs: number) => {
    const next: ClipDragState = { key: handleKey(handle), handle, valueMs }
    setDrag(next)
    optionsRef.current.onPreview(withEditValue(handle.edit, valueMs))
    return next
  }, [])

  const onHandlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>, handle: ClipHandle) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.focus()
      let state: ClipDragState = { key: handleKey(handle), handle, valueMs: handle.edit.valueMs }
      setDrag(state)
      const move = (e: globalThis.PointerEvent) => {
        const { timeAt, snapEnabled, snapPoints, pxPerSecond, onSnapGuide } = optionsRef.current
        const rawMs = timeAt(e.clientX)
        // Alt 临时反转吸附开关
        const snapping = e.altKey ? !snapEnabled : snapEnabled
        const snapped = snapping
          ? snapTime(rawMs, {
              points: snapPoints(handle),
              gridOriginMs: handle.gridOriginMs,
              pxPerSecond
            })
          : { ms: rawMs, snapped: false, kind: null }
        const valueMs = clampValue(handle, snapped.ms - handle.anchorMs)
        onSnapGuide(snapped.snapped ? handle.anchorMs + valueMs : null)
        state = update(handle, valueMs)
      }
      const up = () => {
        window.removeEventListener("pointermove", move)
        window.removeEventListener("pointerup", up)
        window.removeEventListener("pointercancel", cancel)
        finish(state, true)
      }
      const cancel = () => {
        window.removeEventListener("pointermove", move)
        window.removeEventListener("pointerup", up)
        window.removeEventListener("pointercancel", cancel)
        finish(state, false)
      }
      window.addEventListener("pointermove", move)
      window.addEventListener("pointerup", up)
      window.addEventListener("pointercancel", cancel)
    },
    [finish, update]
  )

  const flushKeys = useCallback(() => {
    if (keyTimer.current !== null) window.clearTimeout(keyTimer.current)
    keyTimer.current = null
    const state = keyDrag.current
    keyDrag.current = null
    if (state) finish(state, true)
  }, [finish])

  const onHandleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>, handle: ClipHandle) => {
      if (event.key === "Escape" && keyDrag.current) {
        event.preventDefault()
        event.stopPropagation()
        if (keyTimer.current !== null) window.clearTimeout(keyTimer.current)
        keyTimer.current = null
        keyDrag.current = null
        finish(null, false)
        return
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
      event.preventDefault()
      event.stopPropagation()
      const step = (event.shiftKey ? 1000 : 100) * (event.key === "ArrowLeft" ? -1 : 1)
      const base =
        keyDrag.current && keyDrag.current.key === handleKey(handle)
          ? keyDrag.current.valueMs
          : handle.edit.valueMs
      keyDrag.current = update(handle, clampValue(handle, base + step))
      if (keyTimer.current !== null) window.clearTimeout(keyTimer.current)
      keyTimer.current = window.setTimeout(flushKeys, KEY_COMMIT_IDLE_MS)
    },
    [finish, flushKeys, update]
  )

  // 卸载时提交未完成的键盘微调
  useEffect(() => () => flushKeys(), [flushKeys])

  return { drag, onHandlePointerDown, onHandleKeyDown, flushKeys }
}
