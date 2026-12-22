/**
 * 视频舞台（AAF-148，统一视频视图）：播放器 + 底部视频列表（VideoRail）。
 * - 舞台上滚轮、触屏上下滑、↑↓ 键（原生控制条区域与视频列表内除外）切到上一个 / 下一个视频，可跨文档；滚轮一步之后冷却 600 ms；
 * - 下一个视频预加载（隐藏的 <video preload="auto">，平台文件的地址解析结果同时进入缓存）；
 * - 视频列表有「浮层 / 嵌入」两种显示方式（与演示的多页预览共用个人偏好，默认嵌入）：嵌入排在舞台下方，浮层盖在原生控制条上方，
 *   指针靠近底部时显示、离开数秒后自动隐藏（rail-overlay.ts）；关闭后舞台右上角有按钮可重新打开；
 * - 「显示分页位置」开启时播放器正下方（原生控制条之下）排与视频同宽的分页位置条（每页一块，有大纲标题时显示标题，可点击跳页，半透明高亮随播放进度推进）；视频列表不再显示分页位置条；
 * - 视频左上角为标题、右上角为图标组（分页位置、连播、倍速、打开视频列表），整组浮层指针静止数秒后淡出，指针移动、键盘聚焦或菜单打开时显示（idle-reveal.ts）。
 * 画板指令：video.next / video.prev 切到下一个或上一个视频（已在第一个时回到开头），video.toggle-play 播放或暂停。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { CircleCheck, GalleryHorizontal, Gauge, ListOrdered, Repeat, RotateCcw } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import type { SdocCommand } from "../runtime/command-bus"
import { useIdleReveal } from "../sense-ui/paged/idle-reveal"
import { useRailMode } from "../sense-ui/paged/rail-mode"
import { useRailOverlay } from "../sense-ui/paged/rail-overlay"
import { adjacentPlayable, type QueueItem, sortedPages, stepOf, VIDEO_RATES } from "./playlist"
import { useVideoSrc } from "./use-video-src"
import { NATIVE_CONTROLS_PX, PAGE_STRIP_PX, VideoPlayer } from "./VideoPlayer"
import { VideoRail } from "./VideoRail"
import { useVideoSettingsStore } from "./video-settings-store"

/** 滚轮一步的阈值与两步之间的冷却（毫秒），避免触控板惯性一次滑过多条 */
const WHEEL_THRESHOLD = 30
const WHEEL_COOLDOWN_MS = 600
/** 触屏上下滑一步的最小位移（像素） */
const SWIPE_THRESHOLD = 60
/** 顶部浮层：指针静止多久后淡出（毫秒） */
const TOP_IDLE_MS = 3000
/** 顶部图标按钮样式（深色底，叠在视频上） */
const TOP_BUTTON =
  "grid h-9 min-w-9 cursor-pointer place-items-center rounded-full bg-black/45 px-2 text-white backdrop-blur-sm transition-colors hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-40 disabled:hover:bg-black/45"

/** 带提示的顶部图标：disabled 的按钮收不到指针事件，提示挂在外层 span 上 */
function TopTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** 事件目标是否在视频列表（浮层）内 */
function inRail(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-video-rail]") !== null
}

/** 指针是否落在视频底部的原生控制条区域 */
function inNativeControls(video: HTMLVideoElement | null, clientY: number): boolean {
  if (!video) return false
  return clientY > video.getBoundingClientRect().bottom - NATIVE_CONTROLS_PX
}

/** 预加载下一个视频：地址解析进入缓存，并用隐藏的 video 元素让浏览器缓冲 */
function NextPreload({ item }: { item: QueueItem }) {
  const { data: src } = useVideoSrc(item.video)
  if (!src) return null
  return (
    <video
      src={src}
      muted
      preload="auto"
      tabIndex={-1}
      aria-hidden="true"
      className="pointer-events-none absolute size-px opacity-0"
    />
  )
}

export interface VideoStageProps {
  queue: readonly QueueItem[]
  /** 当前视频在队列中的位置 */
  index: number
  /** 当前视频打开即自动播放（连播进入、用户点播） */
  autoPlay: boolean
  /** 队列已播完：显示「已看完」 */
  finished: boolean
  /** 播放队列中指定位置的视频（跨文档由宿主打开该文档） */
  onPlayAt: (index: number) => void
  /** 切到上一个 / 下一个可播放的视频（跨文档、跳过旧成片）；没有时由宿主处理（下一个到头为已看完） */
  onStep: (delta: -1 | 1) => void
  /** 当前视频播完 */
  onEnded: () => void
  /** 从头再看 */
  onRestart: () => void
  /** 焦点文档的大纲页标题（页序 → 标题）；只用于焦点文档的最新成片，其余视频只显示页码 */
  outlineTitles?: ReadonlyMap<number, string>
  /** 焦点文档（画板中打开的文档）uid */
  focusedDocUid: string
  lastCommand?: SdocCommand | null
}

export function VideoStage({
  queue,
  index,
  autoPlay,
  finished,
  onPlayAt,
  onStep,
  onEnded,
  onRestart,
  outlineTitles,
  focusedDocUid,
  lastCommand
}: VideoStageProps) {
  const current = queue[index]
  const showPages = useVideoSettingsStore((s) => s.showPages)
  const setShowPages = useVideoSettingsStore((s) => s.setShowPages)
  const autoplay = useVideoSettingsStore((s) => s.autoplay)
  const setAutoplay = useVideoSettingsStore((s) => s.setAutoplay)
  const rate = useVideoSettingsStore((s) => s.rate)
  const setRate = useVideoSettingsStore((s) => s.setRate)
  const [rateMenuOpen, setRateMenuOpen] = useState(false)
  const [railOpen, setRailOpen] = useState(true)
  const [railMode, setRailMode] = useRailMode()
  const closeRail = useCallback(() => setRailOpen(false), [])
  const stageRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const railShown = railOpen
  // 视频有原生控制条，不按播放状态隐藏浮层：指针靠近底部时唤起，离开数秒后自动隐藏
  const overlay = useRailOverlay(railShown && railMode === "overlay", false)
  // 顶部浮层：指针静止 3 秒淡出；指针在其上、键盘聚焦或倍速菜单打开时保持显示
  const top = useIdleReveal(true, TOP_IDLE_MS, rateMenuOpen)

  const nextIndex = adjacentPlayable(queue, index, 1)
  const nextItem = nextIndex >= 0 ? queue[nextIndex] : undefined
  const pages = sortedPages(current?.video.pages)
  const hasPages = pages.length > 0
  // 大纲只对焦点文档的最新成片有效：旧导出的页序可能与现在的大纲不一致；邻近文档的大纲没有加载
  const titles =
    current?.docUid === focusedDocUid && current.video.current ? outlineTitles : undefined
  // 分页位置条排在视频下方，视频列表浮层要再抬高一条的高度
  const railBottom = NATIVE_CONTROLS_PX + (showPages && hasPages ? PAGE_STRIP_PX : 0)

  // 滚轮：需要阻止页面滚动，用非被动监听；一步之后冷却一会儿（冷却时刻放 ref，重新监听也不丢）
  const onStepRef = useRef(onStep)
  onStepRef.current = onStep
  const wheelLockedUntil = useRef(0)
  useEffect(() => {
    const element = stageRef.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (inRail(event.target) || inNativeControls(videoRef.current, event.clientY)) return
      event.preventDefault()
      const now = performance.now()
      if (now < wheelLockedUntil.current) return
      const step = stepOf(event.deltaY, WHEEL_THRESHOLD)
      if (step === 0) return
      wheelLockedUntil.current = now + WHEEL_COOLDOWN_MS
      onStepRef.current(step)
    }
    element.addEventListener("wheel", onWheel, { passive: false })
    return () => element.removeEventListener("wheel", onWheel)
  }, [])

  // 进入时聚焦，↑↓ 键可直接切换
  useEffect(() => {
    stageRef.current?.focus({ preventScroll: true })
  }, [])

  // 触屏上下滑：手指上移（起点减终点为正）为下一个；起点在原生控制条或视频列表内时不算
  const touchStart = useRef<number | null>(null)

  // 画板指令（手势等）：每条只处理一次
  const handled = useRef(lastCommand)
  useEffect(() => {
    if (!lastCommand || lastCommand === handled.current) return
    handled.current = lastCommand
    const element = videoRef.current
    switch (lastCommand.type) {
      case "video.next":
        onStepRef.current(1)
        break
      case "video.prev":
        if (adjacentPlayable(queue, index, -1) >= 0) onStepRef.current(-1)
        else if (element) element.currentTime = 0
        break
      case "video.toggle-play":
        if (element?.paused) void element.play().catch(() => {})
        else element?.pause()
        break
    }
  }, [lastCommand, queue, index])

  if (!current) return null
  const title = current.video.title || (current.video.source === "export" ? "导出成片" : "视频")
  const rail = (
    <VideoRail
      queue={queue}
      activeIndex={index}
      onPlay={onPlayAt}
      onStep={onStep}
      mode={railMode}
      onModeChange={setRailMode}
      onClose={closeRail}
      pages={pages}
      showPages={showPages}
      onShowPagesChange={setShowPages}
    />
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <section
        ref={stageRef}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: 舞台需要键盘焦点以响应 ↑↓
        tabIndex={0}
        aria-label="视频"
        className="group/stage relative min-h-0 flex-1 overflow-hidden bg-black outline-none"
        onPointerMove={(event) => {
          top.wake()
          overlay.onStagePointerMove(event)
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault()
            onStep(1)
          } else if (event.key === "ArrowUp") {
            event.preventDefault()
            onStep(-1)
          }
        }}
        onTouchStart={(event) => {
          const touch = event.touches[0]
          touchStart.current =
            !touch || inRail(event.target) || inNativeControls(videoRef.current, touch.clientY)
              ? null
              : touch.clientY
        }}
        onTouchEnd={(event) => {
          const start = touchStart.current
          const end = event.changedTouches[0]?.clientY
          touchStart.current = null
          if (start === null || end === undefined) return
          const step = stepOf(start - end, SWIPE_THRESHOLD)
          if (step !== 0) onStep(step)
        }}
      >
        <VideoPlayer
          key={current.key}
          video={current.video}
          videoRef={videoRef}
          autoPlay={autoPlay}
          onEnded={onEnded}
          showPages={showPages}
          titles={titles}
          className="size-full"
        />
        {nextItem && <NextPreload key={nextItem.key} item={nextItem} />}

        {/* biome-ignore lint/a11y/noStaticElementInteractions: 顶部浮层：左标题、右图标组；隐藏时淡出并设为 inert。内部按键与触摸不冒泡到舞台的 ↑↓ / 滑动切换（菜单是 React 子级，也在此拦截） */}
        <div
          {...top.overlayProps}
          inert={!top.visible}
          onKeyDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 bg-gradient-to-b from-black/60 to-transparent p-3 text-white transition-opacity duration-200",
            top.visible ? "opacity-100" : "opacity-0"
          )}
        >
          <div className="min-w-0 space-y-0.5">
            {current.docTitle !== title && (
              <p className="truncate text-white/70 text-xs">{current.docTitle}</p>
            )}
            <p className="truncate font-medium text-sm">{title}</p>
          </div>
          <div
            className={cn(
              "flex shrink-0 items-center gap-1.5",
              top.visible && "pointer-events-auto"
            )}
          >
            <TopTip
              label={
                !hasPages
                  ? "该视频没有分页信息，重新导出后可用"
                  : showPages
                    ? "隐藏分页位置"
                    : "显示分页位置"
              }
            >
              <button
                type="button"
                aria-label="分页位置"
                aria-pressed={showPages && hasPages}
                disabled={!hasPages}
                onClick={() => setShowPages(!showPages)}
                className={cn(TOP_BUTTON, showPages && hasPages && "bg-white/30")}
              >
                <ListOrdered aria-hidden="true" className="size-4" />
              </button>
            </TopTip>
            <TopTip label={autoplay ? "关闭连播" : "开启连播"}>
              <button
                type="button"
                aria-label="连播"
                aria-pressed={autoplay}
                onClick={() => setAutoplay(!autoplay)}
                className={cn(TOP_BUTTON, autoplay && "bg-white/30")}
              >
                <Repeat aria-hidden="true" className="size-4" />
              </button>
            </TopTip>
            <DropdownMenu open={rateMenuOpen} onOpenChange={setRateMenuOpen}>
              <DropdownMenuTrigger
                aria-label="倍速"
                title="倍速"
                className={cn(TOP_BUTTON, "flex items-center gap-1 text-xs tabular-nums")}
              >
                <Gauge aria-hidden="true" className="size-4" />
                {rate}×
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-32">
                <DropdownMenuRadioGroup
                  value={String(rate)}
                  onValueChange={(value: string) => setRate(Number(value))}
                >
                  {VIDEO_RATES.map((item) => (
                    <DropdownMenuRadioItem key={item} value={String(item)}>
                      {item}×
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            {!railOpen && (
              <TopTip label="打开视频列表">
                <button
                  type="button"
                  aria-label="打开视频列表"
                  onClick={() => setRailOpen(true)}
                  className={TOP_BUTTON}
                >
                  <GalleryHorizontal aria-hidden="true" className="size-4" />
                </button>
              </TopTip>
            )}
          </div>
        </div>
        {finished && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 bg-gradient-to-t from-black/80 to-transparent p-6 text-white">
            <CircleCheck className="size-5" />
            已看完
            <Button variant="secondary" size="sm" onClick={onRestart}>
              <RotateCcw />
              从头再看
            </Button>
          </div>
        )}

        {/* 视频列表浮层：盖在原生控制条上方，不改舞台尺寸；隐藏时保留挂载（封面不重新加载）并设为 inert。
            列表内的按键由卡片轨道处理，不冒泡到舞台的 ↑↓ 切换 */}
        {railShown && railMode === "overlay" && (
          <div
            {...overlay.overlayProps}
            data-video-rail=""
            onKeyDown={(e) => e.stopPropagation()}
            inert={!overlay.visible}
            aria-hidden={!overlay.visible}
            className={cn(
              "absolute inset-x-0 z-30 border-t bg-background/70 backdrop-blur-sm transition-opacity duration-200",
              overlay.visible ? "opacity-100" : "pointer-events-none opacity-0"
            )}
            style={{ bottom: railBottom }}
          >
            {rail}
          </div>
        )}
      </section>
      {/* 嵌入的视频列表：排在舞台下方，舞台随之缩小，不自动隐藏 */}
      {railShown && railMode === "embed" && (
        <div className="shrink-0 border-t bg-background">{rail}</div>
      )}
    </div>
  )
}
