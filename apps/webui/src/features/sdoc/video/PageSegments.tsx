/**
 * 分页位置条（AAF-148）：每页一块，跨本页起点到下一页起点（最后一页到视频结尾），相邻页只交替两种色调（当前页不变色，仅 aria-current 与悬停提示标明）。
 * 播放进度：底色之上、文字之下盖一层进度层，从左边缘填到 currentTime/duration（块按时间比例排布，故为整条宽度的百分比），已播放的部分直接被它覆盖；
 * 经 ref 直接改宽度（timeupdate + 播放中 requestAnimationFrame），不触发 React 重渲染。
 * 块内文字为大纲标题（有时）或页码，超出块宽时裁切（很窄的块什么都不显示，完整信息在悬停提示里）；点块跳到该页起点。
 * 仅排在播放器正下方。
 *
 * @example
 * <PageSegments videoRef={ref} pages={pages} durationMs={durationMs} titles={titles} currentPage={2} onSeek={seek} label="分页位置" height={32} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { type RefObject, useEffect, useMemo, useRef } from "react"
import { cn } from "@/lib/utils"
import type { SdocVideoPage } from "../runtime/resolvers"
import { formatClock, pageSegments } from "./playlist"

/** 块内文字字号（像素） */
const SEGMENT_FONT_PX = 8

/** 两种交替底色，对比很轻；已播放部分由更深的进度层覆盖（明暗主题下都可读） */
const TONES = ["bg-primary/5", "bg-primary/10"] as const

interface PageSegmentsProps {
  /** 被跟踪播放进度的 video 元素 */
  videoRef: RefObject<HTMLVideoElement | null>
  pages: readonly SdocVideoPage[] | undefined
  durationMs: number | undefined
  /** 页序 → 大纲标题；没有时只显示页码 */
  titles?: ReadonlyMap<number, string>
  /** 当前所在页序，-1 为没有 */
  currentPage: number
  onSeek: (startMs: number) => void
  /** 外层 fieldset 的无障碍名称 */
  label: string
  className?: string
  /** 条高（像素） */
  height: number
}

export function PageSegments({
  videoRef,
  pages,
  durationMs,
  titles,
  currentPage,
  onSeek,
  label,
  className,
  height
}: PageSegmentsProps) {
  const segments = useMemo(
    () => pageSegments(pages, durationMs, titles),
    [pages, durationMs, titles]
  )
  const fillRef = useRef<HTMLDivElement>(null)

  // 播放进度高亮：直接改宽度，不经 React 状态
  useEffect(() => {
    const video = videoRef.current
    const fill = fillRef.current
    if (!video || !fill) return
    let frame = 0
    const paint = () => {
      const total = durationMs && durationMs > 0 ? durationMs : video.duration * 1000
      const ratio = Number.isFinite(total) && total > 0 ? (video.currentTime * 1000) / total : 0
      fill.style.width = `${Math.min(1, Math.max(0, ratio)) * 100}%`
    }
    const loop = () => {
      paint()
      frame = requestAnimationFrame(loop)
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
      paint()
    }
    const start = () => {
      if (!frame) frame = requestAnimationFrame(loop)
    }
    paint()
    if (!video.paused && !video.ended) start()
    video.addEventListener("play", start)
    video.addEventListener("playing", start)
    video.addEventListener("pause", stop)
    video.addEventListener("ended", stop)
    video.addEventListener("seeked", paint)
    video.addEventListener("timeupdate", paint)
    video.addEventListener("loadedmetadata", paint)
    video.addEventListener("durationchange", paint)
    return () => {
      cancelAnimationFrame(frame)
      video.removeEventListener("play", start)
      video.removeEventListener("playing", start)
      video.removeEventListener("pause", stop)
      video.removeEventListener("ended", stop)
      video.removeEventListener("seeked", paint)
      video.removeEventListener("timeupdate", paint)
      video.removeEventListener("loadedmetadata", paint)
      video.removeEventListener("durationchange", paint)
    }
  }, [videoRef, durationMs])

  return (
    <fieldset
      aria-label={label}
      className={cn("m-0 min-w-0 border-0 px-3", className)}
      style={{ height }}
    >
      <div className="relative size-full overflow-hidden rounded-md bg-background">
        {/* 底层：两种交替底色，只用来区分相邻页 */}
        {segments.map((segment) => (
          <div
            key={`tone-${segment.index}`}
            aria-hidden="true"
            className={cn("absolute top-0 z-0 h-full", TONES[segment.toneIndex])}
            style={{ left: `${segment.leftPercent}%`, width: `${segment.widthPercent}%` }}
          />
        ))}
        {/* 进度层：已播放过的部分直接覆盖，在底色之上、文字之下，不挡点击 */}
        <div
          ref={fillRef}
          aria-hidden="true"
          data-slot="page-progress"
          className="pointer-events-none absolute top-0 left-0 z-10 h-full"
          style={{
            width: "0%",
            // 直接用主题变量混色，不依赖透明度类名
            backgroundColor: "color-mix(in oklab, var(--primary) 20%, transparent)"
          }}
        />
        {/* 上层：透明的可点击块，只负责文字、分隔线与跳转 */}
        {segments.map((segment) => {
          const active = segment.index === currentPage
          const tip = `第 ${segment.number} 页 · ${formatClock(segment.startMs)}${
            segment.title ? ` · ${segment.title}` : ""
          }`
          return (
            <button
              key={segment.index}
              type="button"
              title={tip}
              aria-label={`跳到${tip}`}
              aria-current={active ? "true" : undefined}
              onClick={() => onSeek(segment.startMs)}
              className="absolute top-0 z-20 flex h-full min-w-px cursor-pointer items-center gap-0.5 overflow-hidden whitespace-nowrap border-background/70 border-r px-1 text-left text-foreground leading-none hover:bg-primary/10 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ring"
              style={{
                left: `${segment.leftPercent}%`,
                width: `${segment.widthPercent}%`,
                // 直接写内联字号：不依赖类名生成，也避免按钮继承到 16px
                fontSize: SEGMENT_FONT_PX
              }}
            >
              <span className="shrink-0 tabular-nums">{segment.number}</span>
              {segment.title && <span className="min-w-0 truncate">{segment.title}</span>}
            </button>
          )
        })}
      </div>{" "}
    </fieldset>
  )
}
