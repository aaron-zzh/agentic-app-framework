/**
 * 配音轨的音量表现（AAF-145 #14503）：
 * - LevelBars：按句的简易条（高度为语速感），波形未加载或加载失败时用；
 * - Waveform：整页配音的真实波形，画在 canvas 上（峰值由宿主解码后给出，见 core/timeline/peaks.ts）。
 * canvas 宽度上限 8192 像素，放大到更宽时按 CSS 拉伸，避免超出浏览器画布尺寸。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useRef } from "react"
import { cn } from "../../core/cn"
import { type Peaks, resamplePeaks } from "../../core/timeline/peaks"

/** 简易条：居中，高度为 level（0～1） */
export function LevelBars({ level, className }: { level: number; className?: string }) {
  return (
    <span
      className={cn(
        "absolute inset-x-0.5 top-1/2 -translate-y-1/2 rounded-sm bg-primary/70",
        className
      )}
      style={{ height: `${Math.round(Math.min(1, Math.max(0, level)) * 100)}%` }}
    />
  )
}

const MAX_CANVAS_PX = 8192

/** 整页波形：宽 widthPx、高 heightPx，按 min / max 画竖线 */
export function Waveform({
  peaks,
  widthPx,
  heightPx,
  className
}: {
  peaks: Peaks
  widthPx: number
  heightPx: number
  className?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const pixels = Math.max(1, Math.min(MAX_CANVAS_PX, Math.round(widthPx)))

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    canvas.width = pixels
    canvas.height = heightPx
    ctx.clearRect(0, 0, pixels, heightPx)
    const { min, max } = resamplePeaks(peaks, 0, peaks.durationMs, pixels)
    // 颜色取自主题变量（canvas 不认 Tailwind 类名），失败时用中性灰
    const color = getComputedStyle(canvas).color || "rgb(120 120 120)"
    ctx.fillStyle = color
    const mid = heightPx / 2
    for (let x = 0; x < pixels; x++) {
      const top = mid - (max[x] ?? 0) * mid
      const bottom = mid - (min[x] ?? 0) * mid
      ctx.fillRect(x, top, 1, Math.max(1, bottom - top))
    }
  }, [peaks, pixels, heightPx])

  return (
    <canvas
      ref={ref}
      className={cn("pointer-events-none absolute top-0 text-primary/60", className)}
      style={{ width: widthPx, height: heightPx }}
    />
  )
}
