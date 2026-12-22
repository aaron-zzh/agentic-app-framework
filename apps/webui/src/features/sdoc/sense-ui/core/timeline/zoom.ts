/**
 * 时间线的缩放与刻度（AAF-145 #14502）：px/秒换算、放大缩小与「适合」、刻度间隔、可见范围、以指针为中心缩放。
 *
 * @example
 * const px = fitZoom(timeline.durationMs, viewportWidth)
 * const step = tickStep(px) // 相邻标签至少相隔 64px 的最小间隔
 *
 * @author AaronZZH & Kiro
 */

export const MIN_PX_PER_SECOND = 2
export const MAX_PX_PER_SECOND = 400
/** 放大 / 缩小每次的倍数 */
export const ZOOM_FACTOR = 1.5
/** 默认缩放 */
export const DEFAULT_PX_PER_SECOND = 24
/** 候选刻度间隔（毫秒） */
export const TICK_STEPS_MS = [100, 500, 1000, 5000, 10_000, 30_000, 60_000] as const
/** 相邻长刻度标签的最小间距（px） */
export const MIN_TICK_LABEL_PX = 64

export function clampZoom(pxPerSecond: number): number {
  if (!Number.isFinite(pxPerSecond)) return DEFAULT_PX_PER_SECOND
  return Math.min(Math.max(pxPerSecond, MIN_PX_PER_SECOND), MAX_PX_PER_SECOND)
}

export function zoomIn(pxPerSecond: number): number {
  return clampZoom(pxPerSecond * ZOOM_FACTOR)
}

export function zoomOut(pxPerSecond: number): number {
  return clampZoom(pxPerSecond / ZOOM_FACTOR)
}

/** 「适合」：全片恰好铺满可见宽度 */
export function fitZoom(durationMs: number, widthPx: number): number {
  if (durationMs <= 0 || widthPx <= 0) return DEFAULT_PX_PER_SECOND
  return clampZoom(widthPx / (durationMs / 1000))
}

export function msToPx(ms: number, pxPerSecond: number): number {
  return (ms / 1000) * pxPerSecond
}

export function pxToMs(px: number, pxPerSecond: number): number {
  return pxPerSecond > 0 ? (px / pxPerSecond) * 1000 : 0
}

/** 长刻度间隔：让相邻标签至少相隔 MIN_TICK_LABEL_PX 的最小候选值；都不够时取最大候选 */
export function tickStep(pxPerSecond: number, minLabelPx: number = MIN_TICK_LABEL_PX): number {
  for (const step of TICK_STEPS_MS) {
    if (msToPx(step, pxPerSecond) >= minLabelPx) return step
  }
  return TICK_STEPS_MS[TICK_STEPS_MS.length - 1] ?? 60_000
}

/** 短刻度间隔：长刻度的 1/5（30 秒时 1/3，即 10 秒） */
export function minorStep(step: number): number {
  return step === 30_000 ? 10_000 : step / 5
}

/** [fromMs, toMs] 内 step 的整数倍 */
export function ticksIn(fromMs: number, toMs: number, step: number): number[] {
  if (step <= 0 || toMs < fromMs) return []
  const ticks: number[] = []
  for (let t = Math.ceil(fromMs / step) * step; t <= toMs; t += step) ticks.push(t)
  return ticks
}

/** 横向滚动位置 → 可见的时间范围 */
export function visibleRange(scrollLeftPx: number, widthPx: number, pxPerSecond: number) {
  return {
    startMs: pxToMs(Math.max(0, scrollLeftPx), pxPerSecond),
    endMs: pxToMs(Math.max(0, scrollLeftPx) + Math.max(0, widthPx), pxPerSecond)
  }
}

/** 以视口内 pointerX 处为中心缩放后的横向滚动位置（指针下的时刻不动） */
export function scrollAfterZoom(
  scrollLeftPx: number,
  pointerX: number,
  fromPxPerSecond: number,
  toPxPerSecond: number
): number {
  const atMs = pxToMs(scrollLeftPx + pointerX, fromPxPerSecond)
  return Math.max(0, msToPx(atMs, toPxPerSecond) - pointerX)
}
