/**
 * 时间尺与选区（AAF-145 #14503）：
 * - TimeRuler：高 24px，长刻度带「0:05」式标签（间隔按缩放自动取，相邻标签至少 64px），短刻度为其 1/5；
 *   只画可见范围附近的刻度；拖动吸附时点亮吸附的时刻。按下与拖动（刮擦、拖出选区）由时间线根处理，这里标 data-timeline-ruler；
 * - RangeOverlay：选区覆盖时间尺与全部轨道（bg-primary/15），两端各一个窄手柄（data-range-edge）可再调整。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { cn } from "../../core/cn"
import { type TimelineClock, useClockSelector } from "../../core/timeline/clock"
import { formatTick } from "../../core/timeline/format"
import { minorStep, msToPx, tickStep, ticksIn } from "../../core/timeline/zoom"

export const RULER_HEIGHT_PX = 24

export interface TimeRulerProps {
  pxPerSecond: number
  offsetPx: number
  durationMs: number
  /** 可见范围（全片时间），只画其中的刻度 */
  viewStartMs: number
  viewEndMs: number
  /** 吸附中的时刻：点亮 */
  snapMs: number | null
}

export function TimeRuler({
  pxPerSecond,
  offsetPx,
  durationMs,
  viewStartMs,
  viewEndMs,
  snapMs
}: TimeRulerProps) {
  const step = tickStep(pxPerSecond)
  const minor = minorStep(step)
  // 两侧多画一屏的余量，横向滚动时不露白
  const span = viewEndMs - viewStartMs
  const from = Math.max(0, viewStartMs - span)
  const to = Math.min(durationMs, viewEndMs + span)
  const majors = ticksIn(from, to, step)
  const minors = ticksIn(from, to, minor).filter((t) => t % step !== 0)
  return (
    <div
      data-timeline-ruler=""
      aria-hidden="true"
      className="sticky top-0 z-10 cursor-text border-b bg-background"
      style={{ height: RULER_HEIGHT_PX }}
    >
      {minors.map((t) => (
        <span
          key={`m${t}`}
          className="absolute bottom-0 h-1.5 w-px bg-border"
          style={{ left: offsetPx + msToPx(t, pxPerSecond) }}
        />
      ))}
      {majors.map((t) => (
        <span
          key={`M${t}`}
          className="absolute bottom-0 h-3 w-px bg-muted-foreground/60"
          style={{ left: offsetPx + msToPx(t, pxPerSecond) }}
        >
          <span className="absolute bottom-3 left-1 whitespace-nowrap text-[10px] text-muted-foreground tabular-nums">
            {formatTick(t, step)}
          </span>
        </span>
      ))}
      {snapMs !== null && (
        <span
          className="absolute bottom-0 h-full w-0.5 -translate-x-1/2 bg-primary"
          style={{ left: offsetPx + msToPx(snapMs, pxPerSecond) }}
        />
      )}
    </div>
  )
}

export interface RangeOverlayProps {
  clock: TimelineClock
  pxPerSecond: number
  offsetPx: number
}

/** 选区覆盖层；没有选区时不画 */
export function RangeOverlay({ clock, pxPerSecond, offsetPx }: RangeOverlayProps) {
  const range = useClockSelector(clock, (snapshot) => snapshot.range)
  if (!range) return null
  const left = offsetPx + msToPx(range.startMs, pxPerSecond)
  const width = msToPx(range.endMs - range.startMs, pxPerSecond)
  return (
    <div
      className="pointer-events-none absolute top-0 bottom-0 z-10 bg-primary/15"
      style={{ left, width }}
    >
      {(["start", "end"] as const).map((edge) => (
        <span
          key={edge}
          data-range-edge={edge}
          aria-hidden="true"
          className={cn(
            "pointer-events-auto absolute top-0 w-2 cursor-ew-resize rounded-sm bg-primary/60",
            edge === "start" ? "-left-1" : "-right-1"
          )}
          style={{ height: RULER_HEIGHT_PX }}
        />
      ))}
    </div>
  )
}
