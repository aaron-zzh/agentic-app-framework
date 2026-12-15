/**
 * 锚点：界面上可被引导层突出的位置，按名称登记（如 nav、topbar.me、command-line）。
 * 容器经属性 anchor 登记自身；不是容器的元素用 useGuideAnchor 取一个 ref 回调挂上去。
 * 元素卸载时自动注销；同名后登记的覆盖先登记的，注销时只删自己。
 *
 * @example
 * <SenseContainer anchor="nav" contexts={["region:nav"]}>…</SenseContainer>
 * const ref = useGuideAnchor<HTMLDivElement>("topbar.history"); <div ref={ref}>…</div>
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useSyncExternalStore } from "react"

const anchors = new Map<string, HTMLElement>()
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 登记锚点，返回注销函数 */
export function registerAnchor(name: string, element: HTMLElement): () => void {
  anchors.set(name, element)
  emit()
  return () => {
    if (anchors.get(name) !== element) return
    anchors.delete(name)
    emit()
  }
}

/** 按名称取锚点元素；未登记时为 null，登记或注销后重新渲染 */
export function useAnchorElement(name: string | undefined): HTMLElement | null {
  return useSyncExternalStore(
    subscribe,
    () => (name ? (anchors.get(name) ?? null) : null),
    () => null
  )
}

/** 把元素登记为锚点的 ref 回调；name 为空时不登记 */
export function useGuideAnchor<T extends HTMLElement>(name: string | undefined) {
  return useCallback(
    (element: T | null) => (element && name ? registerAnchor(name, element) : undefined),
    [name]
  )
}
