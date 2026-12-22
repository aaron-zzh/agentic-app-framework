/**
 * 视频视图底部的视频列表（AAF-148，样式与行为对齐演示的多页预览 page-rail）：
 * 卡片轨道（sense.carousel-cards）按播放顺序排列「系列中前一份文档的视频、本文档的视频、后两份文档的视频」，
 * 以文档标题分组；当前视频高亮并转到正中，点卡片即播放（跨文档由宿主打开该文档）。
 * 卡片封面为首帧（<video preload="metadata"> 静音，进入可视区才加载）或占位图标，带时长与「不是最新」「旧版本」标记。
 * 头部：左为显示方式「浮层 / 嵌入」（与多页预览共用个人偏好），正中为上一个 / 下一个，右为「分页位置」开关（控制播放器下方的分页位置条）、说明与关闭。
 *
 * @example
 * <VideoRail queue={queue} activeIndex={3} onPlay={play} onStep={step} mode="embed" ... />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronLeft, ChevronRight, Film, Info, ListOrdered, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import type { SdocDocVideo, SdocVideoPage } from "../runtime/resolvers"
import { RAIL_HEADER_BUTTON, RailModeToggle } from "../sense-ui/paged/rail-controls"
import type { RailMode } from "../sense-ui/paged/rail-mode"
import { type CarouselCard, CarouselCards } from "../sense-ui/widgets/carousel-cards"
import { formatClock, type QueueItem } from "./playlist"
import { useVideoSrc } from "./use-video-src"

/** 卡片封面尺寸（与多页预览一致，16:9） */
const THUMB = { w: 176, h: 99 }

/** 封面：进入可视区后才取地址，用静音的 <video preload="metadata"> 显示首帧；取不到时为占位图标 */
function VideoPoster({ video }: { video: SdocDocVideo }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!element || seen) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setSeen(true)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [seen])
  const { data: src } = useVideoSrc(video, seen)
  return (
    <div ref={ref} className="absolute inset-0 grid place-items-center bg-muted">
      {src ? (
        <video
          src={`${src}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none size-full object-cover"
        />
      ) : (
        <Film aria-hidden="true" className="size-6 text-muted-foreground/60" />
      )}
    </div>
  )
}

/** 卡片封面：首帧 + 状态标记 + 时长 */
function VideoCover({ item }: { item: QueueItem }) {
  const { video, older } = item
  const outdated = !older && video.source === "export" && !video.current
  return (
    <div className="absolute inset-0">
      <VideoPoster video={video} />
      {(older || outdated) && (
        <Badge variant={older ? "outline" : "secondary"} className="absolute top-2 right-2">
          {older ? "旧版本" : "不是最新"}
        </Badge>
      )}
      {video.durationMs !== undefined && (
        <span className="absolute right-1.5 bottom-1.5 rounded bg-black/65 px-1 py-0.5 text-[11px] text-white tabular-nums">
          {formatClock(video.durationMs)}
        </span>
      )}
    </div>
  )
}

/** 带提示的头部图标按钮：disabled 时按钮收不到指针事件，提示挂在外层 span 上 */
function HeaderTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export interface VideoRailProps {
  queue: readonly QueueItem[]
  /** 当前视频在队列中的位置 */
  activeIndex: number
  /** 点卡片：队列中的位置 */
  onPlay: (index: number) => void
  /** 头部上一个 / 下一个（跳过旧成片，可跨文档） */
  onStep: (delta: -1 | 1) => void
  mode: RailMode
  onModeChange: (mode: RailMode) => void
  onClose: () => void
  /** 当前视频的分页位置（已排序），只用于判断开关是否可用；为空时「分页位置」开关不可用 */
  pages: readonly SdocVideoPage[]
  showPages: boolean
  onShowPagesChange: (show: boolean) => void
}

export function VideoRail({
  queue,
  activeIndex,
  onPlay,
  onStep,
  mode,
  onModeChange,
  onClose,
  pages,
  showPages,
  onShowPagesChange
}: VideoRailProps) {
  const items: CarouselCard[] = queue.map((item) => ({
    id: item.key,
    title: item.video.title || (item.video.source === "export" ? "导出成片" : "视频"),
    group: item.docTitle,
    cover: <VideoCover item={item} />
  }))
  const hasPages = pages.length > 0
  const pagesLabel = !hasPages
    ? "该视频没有分页信息，重新导出后可用"
    : showPages
      ? "隐藏分页位置"
      : "显示分页位置"
  const header = (
    <div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3">
        <RailModeToggle mode={mode} onChange={onModeChange} label="视频列表显示方式" />
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="上一个视频"
            onClick={() => onStep(-1)}
            className={RAIL_HEADER_BUTTON}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
          <span aria-live="polite" className="min-w-14 text-center text-xs tabular-nums">
            {activeIndex + 1}
            <span aria-hidden="true"> / </span>
            <span className="sr-only">共</span>
            {queue.length}
          </span>
          <button
            type="button"
            aria-label="下一个视频"
            onClick={() => onStep(1)}
            className={RAIL_HEADER_BUTTON}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </div>
        <div className="flex items-center justify-self-end">
          <HeaderTip label={pagesLabel}>
            <button
              type="button"
              aria-label="分页位置"
              aria-pressed={showPages && hasPages}
              disabled={!hasPages}
              onClick={() => onShowPagesChange(!showPages)}
              className={cn(RAIL_HEADER_BUTTON, showPages && hasPages && "bg-accent")}
            >
              <ListOrdered aria-hidden="true" className="size-4" />
            </button>
          </HeaderTip>
          <HeaderTip label="显式下一篇（即将上线）">
            <button
              type="button"
              aria-label="显式下一篇（即将上线）"
              className={cn(RAIL_HEADER_BUTTON, "cursor-default text-muted-foreground")}
            >
              <Info aria-hidden="true" className="size-4" />
            </button>
          </HeaderTip>
          <button
            type="button"
            aria-label="关闭视频列表"
            onClick={onClose}
            className={RAIL_HEADER_BUTTON}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
    </div>
  )
  return (
    <CarouselCards
      items={items}
      active={activeIndex}
      onSelect={onPlay}
      title="视频"
      header={header}
      cardWidth={THUMB.w}
      aspect={THUMB.w / THUMB.h}
    />
  )
}
