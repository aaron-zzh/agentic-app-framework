/**
 * 长按手势：主键（鼠标左键、触点、笔）按住不动超过 delay 后触发，移动超过 tolerance 或松开即取消。
 * 触发前不拦截任何指针事件，不影响画板上的选择与拖动；按在按钮、链接、输入框等可交互元素上不触发。
 *
 * @example
 * const longPress = useLongPress((x, y) => openMenu(x, y))
 * <section {...longPress} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useEffect, useRef } from "react"

/** 按在这些元素上不触发长按 */
const INTERACTIVE =
  "button, a, input, textarea, select, [contenteditable], [role='menuitem'], [role='button']"

interface LongPressOptions {
  /** 按住多久触发（ms） */
  delay?: number
  /** 允许的抖动距离（px） */
  tolerance?: number
}

export function useLongPress(
  onLongPress: (x: number, y: number) => void,
  { delay = 450, tolerance = 8 }: LongPressOptions = {}
) {
  const pressRef = useRef<{ id: number; x: number; y: number; timer: number } | null>(null)

  const cancel = useCallback(() => {
    if (pressRef.current) window.clearTimeout(pressRef.current.timer)
    pressRef.current = null
  }, [])

  useEffect(() => cancel, [cancel])

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return
      if (e.target instanceof Element && e.target.closest(INTERACTIVE)) return
      cancel()
      const { clientX: x, clientY: y, pointerId: id } = e
      const timer = window.setTimeout(() => {
        pressRef.current = null
        onLongPress(x, y)
      }, delay)
      pressRef.current = { id, x, y, timer }
    },
    [cancel, delay, onLongPress]
  )

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const press = pressRef.current
      if (!press || e.pointerId !== press.id) return
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > tolerance) cancel()
    },
    [cancel, tolerance]
  )

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel
  }
}
