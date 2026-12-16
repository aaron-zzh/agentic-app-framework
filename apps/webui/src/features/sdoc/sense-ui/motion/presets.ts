/**
 * 动效与转场预设的求值（见 docs/design/sdoc/presentation.md「分页视图」）：纯函数，
 * (预设, 参数, 局部时间) → 样式，播放与逐帧渲染共用；不用 CSS 过渡与 keyframes，也不依赖 framer-motion 的计时。
 *
 * @example
 * nodeMotionStyle(node, 300, 5000) // { opacity: 0.6, transform: "translateY(24px)" }
 * transitionStyles({ preset: "push", durationMs: 600 }, 0.5)
 *
 * @author AaronZZH & Kiro
 */

import type { Direction, Page, PageNode, Transition } from "../core/model/paged-view.schema"

export interface MotionStyle {
  opacity: number
  transform: string
  clipPath?: string
}

const IDLE: MotionStyle = { opacity: 1, transform: "none" }
const FLY_DISTANCE = 120

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1)
}

/** 先快后慢 */
function easeOut(p: number) {
  return 1 - (1 - p) ** 3
}

function offset(direction: Direction | undefined, distance: number) {
  switch (direction ?? "up") {
    case "left":
      return `translateX(${-distance}px)`
    case "right":
      return `translateX(${distance}px)`
    case "down":
      return `translateY(${-distance}px)`
    default:
      return `translateY(${distance}px)`
  }
}

/** 进入：p 为 0～1 的进度 */
function enter(preset: string, p: number, direction?: Direction): MotionStyle {
  const e = easeOut(p)
  switch (preset) {
    case "fly-in":
      return { opacity: e, transform: offset(direction, FLY_DISTANCE * (1 - e)) }
    case "zoom-in":
      return { opacity: e, transform: `scale(${0.6 + 0.4 * e})` }
    case "wipe-in":
      return { opacity: 1, transform: "none", clipPath: `inset(0 ${100 - e * 100}% 0 0)` }
    default:
      return { opacity: e, transform: "none" }
  }
}

/** 退出：p 为 0～1 的进度 */
function exit(preset: string, p: number, direction?: Direction): MotionStyle {
  const e = easeOut(p)
  if (preset === "fly-out")
    return { opacity: 1 - e, transform: offset(direction, -FLY_DISTANCE * e) }
  return { opacity: 1 - e, transform: "none" }
}

/** 强调：在时长内往返一次 */
function emphasis(preset: string, p: number): MotionStyle {
  const wave = Math.sin(Math.PI * p)
  const scale = preset === "grow" ? 1 + 0.15 * wave : 1 + 0.06 * wave
  return { opacity: 1, transform: `scale(${scale})` }
}

/**
 * 节点在页内时刻 local 的样式与是否可见：先看 timing 区间，再按进入、强调、退出的顺序取样式。
 * pageDurationMs 用于 timing.end 缺省（整页可见）。
 */
export function nodeMotionStyle(
  node: PageNode,
  local: number,
  pageDurationMs: number
): MotionStyle | null {
  const start = node.timing?.start ?? 0
  const end = node.timing?.end ?? pageDurationMs
  if (local < start || local > end) return null
  const since = local - start
  const { enter: inMotion, emphasis: midMotion, exit: outMotion } = node.motion ?? {}

  if (inMotion) {
    const p = (since - inMotion.start) / inMotion.durationMs
    if (p < 0) return { opacity: 0, transform: "none" }
    if (p < 1) return enter(inMotion.preset, p, inMotion.params?.direction)
  }
  if (outMotion && end - local < outMotion.durationMs) {
    return exit(
      outMotion.preset,
      1 - (end - local) / outMotion.durationMs,
      outMotion.params?.direction
    )
  }
  if (midMotion) {
    const p = (since - midMotion.start) / midMotion.durationMs
    if (p >= 0 && p < 1) return emphasis(midMotion.preset, p)
  }
  return IDLE
}

/**
 * 一页转场与各节点进入动效都已播完的最早时刻（不超过页时长）：暂停在页开头时用它画「海报帧」，
 * 让封面的标题等在静止时也看得见。
 */
export function settledLocal(page: Page, pageDurationMs: number): number {
  let settled = page.transition?.durationMs ?? 0
  for (const layer of page.layers) {
    for (const node of layer.nodes) {
      const enterMotion = node.motion?.enter
      const done =
        (node.timing?.start ?? 0) + (enterMotion ? enterMotion.start + enterMotion.durationMs : 0)
      settled = Math.max(settled, done)
    }
  }
  return Math.min(settled, Math.max(pageDurationMs - 1, 0))
}

/** 转场：p 为 0～1 的进度，返回上一页（离开）与本页（进入）的样式 */
export function transitionStyles(
  transition: Transition,
  p: number
): { prev: MotionStyle; next: MotionStyle } {
  const e = easeOut(clamp01(p))
  const direction = transition.params?.direction ?? "left"
  const horizontal = direction === "left" || direction === "right"
  const sign = direction === "left" || direction === "up" ? -1 : 1
  switch (transition.preset) {
    case "fade":
      return {
        prev: { opacity: 1 - e, transform: "none" },
        next: { opacity: e, transform: "none" }
      }
    case "push": {
      const axis = horizontal ? "X" : "Y"
      return {
        prev: { opacity: 1, transform: `translate${axis}(${sign * e * 100}%)` },
        next: { opacity: 1, transform: `translate${axis}(${-sign * (1 - e) * 100}%)` }
      }
    }
    case "zoom":
      return {
        prev: { opacity: 1 - e, transform: `scale(${1 + 0.1 * e})` },
        next: { opacity: e, transform: `scale(${0.9 + 0.1 * e})` }
      }
    default:
      return { prev: { opacity: 0, transform: "none" }, next: IDLE }
  }
}
