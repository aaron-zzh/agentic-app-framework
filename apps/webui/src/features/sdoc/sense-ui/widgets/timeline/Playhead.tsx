/**
 * 播放头（AAF-145 #14503）：贯穿时间尺与全部轨道的竖线，时间尺内有 8px 圆点把手。
 * 订阅时钟直接改 transform 与读屏文字，不经 React 状态逐帧渲染整条时间线；拖动裁剪手柄时隐藏。
 * 把手 role=slider（按键由时间线根统一处理），按下拖动即刮擦（由时间尺处理）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useRef } from "react"
import { cn } from "../../core/cn"
import type { TimelineClock } from "../../core/timeline/clock"
import { msToPx } from "../../core/timeline/zoom"

export interface PlayheadProps {
  clock: TimelineClock
  pxPerSecond: number
  /** 内容区左侧留白（px） */
  offsetPx: number
  durationMs: number
  hidden: boolean
  /** 读屏文字，如「12.3 秒，第 2 页」 */
  describe: (ms: number) => string
}

export function Playhead({
  clock,
  pxPerSecond,
  offsetPx,
  durationMs,
  hidden,
  describe
}: PlayheadProps) {
  const lineRef = useRef<HTMLDivElement>(null)
  const knobRef = useRef<HTMLDivElement>(null)
  const describeRef = useRef(describe)
  describeRef.current = describe

  useEffect(() => {
    const sync = () => {
      const t = clock.getTime()
      const x = offsetPx + msToPx(t, pxPerSecond)
      if (lineRef.current) lineRef.current.style.transform = `translateX(${x}px)`
      const knob = knobRef.current
      if (knob) {
        knob.setAttribute("aria-valuenow", String(Math.round(t)))
        knob.setAttribute("aria-valuetext", describeRef.current(t))
      }
    }
    sync()
    return clock.subscribe(sync)
  }, [clock, pxPerSecond, offsetPx])

  return (
    <div
      ref={lineRef}
      aria-hidden={hidden || undefined}
      className={cn(
        "pointer-events-none absolute top-0 bottom-0 left-0 z-20 w-px bg-foreground",
        hidden && "opacity-0"
      )}
    >
      <div
        ref={knobRef}
        role="slider"
        tabIndex={-1}
        aria-label="播放头"
        aria-valuemin={0}
        aria-valuenow={0}
        aria-valuemax={Math.round(durationMs)}
        aria-orientation="horizontal"
        className="pointer-events-auto absolute top-2 left-1/2 size-2 -translate-x-1/2 cursor-ew-resize rounded-full bg-foreground"
      />
    </div>
  )
}
