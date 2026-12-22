/**
 * 空闲自动隐藏（AAF-145 预览轨道浮层、AAF-148 视频顶部浮层共用）：
 * 唤起（wake）后保持显示，停顿 idleMs 后隐藏；指针停在浮层上、键盘焦点在浮层内（只认 :focus-visible，
 * 点击带来的焦点不算）或 hold 为真（如浮层里的菜单打开）时一直显示；hold 结束后重新计时。
 *
 * @example
 * const reveal = useIdleReveal(true, 3000, menuOpen)
 * <div onPointerMove={reveal.wake}>
 *   <div {...reveal.overlayProps} inert={!reveal.visible} />
 * </div>
 *
 * @author AaronZZH & Kiro
 */

import { useCallback, useEffect, useRef, useState } from "react"

export function useIdleReveal(enabled: boolean, idleMs: number, hold = false) {
  const [awake, setAwake] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const wake = useCallback(() => {
    setAwake(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setAwake(false), idleMs)
  }, [idleMs])
  // 启用时先显示一次
  useEffect(() => {
    if (enabled) wake()
  }, [enabled, wake])
  // hold 结束（菜单关闭等）后重新计时
  const wasHeld = useRef(hold)
  useEffect(() => {
    if (wasHeld.current && !hold) wake()
    wasHeld.current = hold
  }, [hold, wake])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const overlayProps = {
    onPointerEnter: () => setHovered(true),
    onPointerLeave: () => {
      setHovered(false)
      wake()
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) =>
      setFocused(e.target instanceof HTMLElement && e.target.matches(":focus-visible")),
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false)
    }
  }
  return {
    visible: enabled && (awake || hovered || focused || hold),
    wake,
    overlayProps
  }
}
