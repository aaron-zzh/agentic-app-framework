/**
 * 拖动吸附（AAF-145 #14502，阈值取自 Kokonut UI Clip Trimmer 的 SNAP_PX，MIT）：
 * 吸附点有两类——整秒网格（按手柄的网格原点）与句边界；拖动点离吸附点不超过 SNAP_PX 像素时吸上。
 *
 * @example
 * const points = collectSnapPoints(tracks, ["transcript"], handle.anchorMs)
 * const result = snapTime(pointerMs, { points, gridOriginMs: handle.gridOriginMs, pxPerSecond })
 * if (result.snapped) highlight(result.ms)
 *
 * @author AaronZZH & Kiro
 */

import type { Track } from "./model"
import { pxToMs } from "./zoom"

/** 吸附阈值（px） */
export const SNAP_PX = 5
/** 整秒网格 */
export const SNAP_GRID_MS = 1000

export interface SnapOptions {
  /** 句边界等离散吸附点（全片时刻） */
  points: readonly number[]
  /** 整秒网格原点；省略时不吸网格 */
  gridOriginMs?: number
  gridStepMs?: number
  pxPerSecond: number
  thresholdPx?: number
}

export interface SnapResult {
  ms: number
  /** 是否吸上 */
  snapped: boolean
  /** 吸上的类型：网格或吸附点 */
  kind: "grid" | "point" | null
}

/** 取阈值内最近的吸附点；网格与离散点同时命中时取更近者 */
export function snapTime(posMs: number, options: SnapOptions): SnapResult {
  const threshold = pxToMs(options.thresholdPx ?? SNAP_PX, options.pxPerSecond)
  let best: SnapResult = { ms: posMs, snapped: false, kind: null }
  let bestDistance = Number.POSITIVE_INFINITY
  const consider = (candidate: number, kind: "grid" | "point") => {
    const distance = Math.abs(candidate - posMs)
    if (distance <= threshold && distance < bestDistance) {
      bestDistance = distance
      best = { ms: candidate, snapped: true, kind }
    }
  }
  if (options.gridOriginMs !== undefined) {
    const step = options.gridStepMs ?? SNAP_GRID_MS
    const origin = options.gridOriginMs
    consider(origin + Math.round((posMs - origin) / step) * step, "grid")
  }
  for (const point of options.points) consider(point, "point")
  return best
}

/**
 * 从指定轨道收集句边界（片段起止）；只取不晚于 untilMs 的点——拖动时其后的片段整体平移，旧位置没有意义。
 * 结果去重并升序。
 */
export function collectSnapPoints(
  tracks: readonly Track[],
  trackIds: readonly string[],
  untilMs: number
): number[] {
  const points = new Set<number>()
  for (const track of tracks) {
    if (!trackIds.includes(track.id)) continue
    for (const clip of track.clips) {
      if (clip.tone === "placeholder") continue
      if (clip.startMs <= untilMs) points.add(clip.startMs)
      if (clip.endMs <= untilMs) points.add(clip.endMs)
    }
  }
  return [...points].sort((a, b) => a - b)
}
