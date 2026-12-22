/**
 * 时间线 sense.timeline（AAF-145 #14503，与文档类型无关，不引用 features/sdoc）：
 * 工具栏 + 轨道头列（横向滚动时固定）+ 共用横向滚动容器（时间尺、轨道、页分隔线、选区、吸附参考线、播放头）。
 * - 点击时间尺或轨道空白处跳到该时刻，按住拖动即刮擦（刮擦中暂停，松开不续播）；在时间尺上离播放头超过 4px 处拖动拖出选区，
 *   拖出后循环自动开启；选区两端的手柄可再调整；双击片段把选区设为该片段；
 * - 播放时播放头离开可见区域即向前翻一屏，使播放头回到左侧 10% 处；用户手动滚动后本次播放不再自动翻屏；
 * - Ctrl/⌘ + 滚轮以指针为中心缩放；缩放为 null 时按「适合」铺满可见宽度；
 * - 片段点选写入选中对象，裁剪手柄拖动经 onPreviewEdit 预览、松开 onCommitEdit 提交（见 use-clip-drag）；
 * - 键盘见 use-timeline-keys。时间只来自传入的时钟，播放头订阅时钟直接写 DOM。
 *
 * @example
 * <Timeline data={data} clock={clock} selection={selection} onSelect={select}
 *   onPreviewEdit={setPreview} onCommitEdit={commit} pxPerSecond={null} onZoomChange={setZoom}
 *   snap onSnapChange={setSnap} canUndo={false} canRedo={false} onUndo={undo} onRedo={redo}
 *   editable describeTime={(ms) => `${ms / 1000} 秒`} snapTrackIds={["transcript"]} label="剪辑" />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { AudioLines, Captions, Loader2, RectangleHorizontal, UserRound } from "lucide-react"
import {
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from "react"
import { cn } from "../../core/cn"
import { type TimelineClock, useClockSelector } from "../../core/timeline/clock"
import type {
  Clip,
  ClipHandle,
  TimelineData,
  TimelineEdit,
  TimelineSelection,
  Track
} from "../../core/timeline/model"
import { collectSnapPoints, snapTime } from "../../core/timeline/snap"
import { fitZoom, msToPx, pxToMs, visibleRange, zoomIn, zoomOut } from "../../core/timeline/zoom"
import { Playhead } from "./Playhead"
import { TimelineToolbar } from "./TimelineToolbar"
import { RangeOverlay, RULER_HEIGHT_PX, TimeRuler } from "./TimeRuler"
import { TrackRow } from "./TrackRow"
import { useClipDrag } from "./use-clip-drag"
import { useTimelineKeys } from "./use-timeline-keys"

/** 内容区左右留白（px） */
const OFFSET_PX = 8
/** 在时间尺上离播放头超过这么多像素才拖出选区，否则刮擦 */
const RANGE_START_PX = 4
/** 自动翻屏后播放头所在的位置（可见宽度的比例） */
const FOLLOW_RATIO = 0.1

const TRACK_ICONS: Record<Track["icon"], typeof AudioLines> = {
  page: RectangleHorizontal,
  transcript: Captions,
  audio: AudioLines,
  avatar: UserRound
}

export interface TimelineProps {
  data: TimelineData
  clock: TimelineClock
  selection: TimelineSelection | null
  onSelect: (selection: TimelineSelection | null) => void
  onPreviewEdit: (edit: TimelineEdit | null) => void
  onCommitEdit: (edit: TimelineEdit) => void
  /** 缩放（px/秒）；null 时按「适合」 */
  pxPerSecond: number | null
  onZoomChange: (pxPerSecond: number) => void
  snap: boolean
  onSnapChange: (snap: boolean) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  /** 编辑模式：浏览模式下没有手柄，工具栏提示切换 */
  editable: boolean
  /** 工具栏右侧插槽 */
  actions?: ReactNode
  /** 读屏：时刻 → 文字，如「12.3 秒，第 2 页」 */
  describeTime: (ms: number) => string
  /** 收集句边界吸附点的轨道 */
  snapTrackIds: readonly string[]
  label: string
  className?: string
}

/** 时刻 t 所在页：页开头不晚于 t 的个数 */
function pageAt(pageStarts: readonly number[], t: number): number {
  let index = 0
  for (const start of pageStarts) if (start <= t) index++
  return index
}

export function Timeline({
  data,
  clock,
  selection,
  onSelect,
  onPreviewEdit,
  onCommitEdit,
  pxPerSecond: zoom,
  onZoomChange,
  snap,
  onSnapChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  editable,
  actions,
  describeTime,
  snapTrackIds,
  label,
  className
}: TimelineProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const headsRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ width: 0, scrollLeft: 0 })
  const [snapGuide, setSnapGuide] = useState<number | null>(null)
  const pendingScroll = useRef<number | null>(null)
  const userScrolled = useRef(false)

  const fit = fitZoom(data.durationMs, Math.max(0, viewport.width - OFFSET_PX * 2))
  const px = zoom ?? fit
  const contentWidth = msToPx(data.durationMs, px) + OFFSET_PX * 2
  const view = visibleRange(viewport.scrollLeft - OFFSET_PX, viewport.width, px)
  const playingPage = useClockSelector(clock, (s) => pageAt(data.pageStarts, s.t))

  // 可见宽度
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setViewport((v) => ({ ...v, width: entry.contentRect.width }))
    })
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [])

  // 以指针为中心缩放后恢复滚动位置
  // biome-ignore lint/correctness/useExhaustiveDependencies: 缩放比例变化后执行一次
  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (scroller && pendingScroll.current !== null) scroller.scrollLeft = pendingScroll.current
    pendingScroll.current = null
  }, [px])

  const zoomTo = useCallback(
    (next: number, pointerX?: number) => {
      const scroller = scrollerRef.current
      if (scroller) {
        const x = pointerX ?? scroller.clientWidth / 2
        const atMs = pxToMs(scroller.scrollLeft + x - OFFSET_PX, px)
        pendingScroll.current = Math.max(0, msToPx(atMs, next) + OFFSET_PX - x)
      }
      onZoomChange(next)
    },
    [px, onZoomChange]
  )
  const onZoomIn = useCallback(() => zoomTo(zoomIn(px)), [zoomTo, px])
  const onZoomOut = useCallback(() => zoomTo(zoomOut(px)), [zoomTo, px])
  const onFit = useCallback(() => {
    pendingScroll.current = 0
    onZoomChange(fit)
  }, [fit, onZoomChange])

  // Ctrl/⌘ + 滚轮缩放（须非被动监听才能阻止页面缩放）；其余滚轮视为用户手动滚动
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) {
        userScrolled.current = true
        return
      }
      event.preventDefault()
      const pointerX = event.clientX - scroller.getBoundingClientRect().left
      zoomTo(event.deltaY < 0 ? zoomIn(px) : zoomOut(px), pointerX)
    }
    scroller.addEventListener("wheel", onWheel, { passive: false })
    return () => scroller.removeEventListener("wheel", onWheel)
  }, [zoomTo, px])

  // 播放跟随：播放头离开可见区域时翻屏；每次开始播放重置「用户手动滚动」
  useEffect(() => {
    let wasPlaying = clock.playing
    return clock.subscribe(() => {
      const { t, playing } = clock.getSnapshot()
      if (playing && !wasPlaying) userScrolled.current = false
      wasPlaying = playing
      const scroller = scrollerRef.current
      if (!playing || !scroller || userScrolled.current) return
      const x = OFFSET_PX + msToPx(t, px)
      const width = scroller.clientWidth
      if (x < scroller.scrollLeft || x > scroller.scrollLeft + width - 8) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        scroller.scrollTo({
          left: Math.max(0, x - width * FOLLOW_RATIO),
          behavior: reduce ? "auto" : "smooth"
        })
      }
    })
  }, [clock, px])

  /** 指针 clientX → 全片时刻（截到全片内） */
  const timeAt = useCallback(
    (clientX: number) => {
      const rect = contentRef.current?.getBoundingClientRect()
      const ms = pxToMs(clientX - (rect?.left ?? 0) - OFFSET_PX, px)
      return Math.min(Math.max(ms, 0), data.durationMs)
    },
    [px, data.durationMs]
  )

  const snapPoints = useCallback(
    (handle: ClipHandle) => collectSnapPoints(data.tracks, snapTrackIds, handle.anchorMs),
    [data.tracks, snapTrackIds]
  )

  const { drag, onHandlePointerDown, onHandleKeyDown } = useClipDrag({
    pxPerSecond: px,
    snapEnabled: snap,
    timeAt,
    snapPoints,
    onPreview: onPreviewEdit,
    onCommit: onCommitEdit,
    onSnapGuide: setSnapGuide
  })

  const selectClip = useCallback((clip: Clip) => onSelect(clip.target), [onSelect])
  const loopClip = useCallback(
    (clip: Clip) => {
      clock.setRange({ startMs: clip.startMs, endMs: clip.endMs })
      clock.setLooping(true)
    },
    [clock]
  )

  const onKeyDown = useTimelineKeys({
    clock,
    onActivateClip: (id) => {
      for (const track of data.tracks) {
        const clip = track.clips.find((item) => item.id === id)
        if (clip) {
          onSelect(clip.target)
          return
        }
      }
    },
    onClearSelection: () => {
      if (!selection) return false
      onSelect(null)
      return true
    },
    onUndo,
    onRedo,
    onZoomIn,
    onZoomOut,
    onFit
  })

  /** 刮擦、拖出选区、调整选区两端；片段与手柄自己阻止冒泡 */
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const target = event.target as HTMLElement
    const startT = timeAt(event.clientX)
    const startX = event.clientX
    const edge = target.closest<HTMLElement>("[data-range-edge]")?.dataset.rangeEdge
    const inRuler = target.closest("[data-timeline-ruler]") !== null
    const playheadX = OFFSET_PX + msToPx(clock.getTime(), px)
    const contentLeft = contentRef.current?.getBoundingClientRect().left ?? 0
    const nearPlayhead = Math.abs(startX - contentLeft - playheadX) <= RANGE_START_PX
    const range = clock.getSnapshot().range
    type Mode = "scrub" | "pending-range" | "range" | "edge"
    let mode: Mode = edge && range ? "edge" : inRuler && !nearPlayhead ? "pending-range" : "scrub"
    const fixedEdge = edge === "start" ? range?.endMs : range?.startMs
    if (mode === "scrub") {
      clock.pause()
      clock.seek(startT)
    }
    event.preventDefault()
    const snapped = (ms: number, altKey: boolean) => {
      const on = altKey ? !snap : snap
      if (!on) return ms
      const points = collectSnapPoints(data.tracks, snapTrackIds, data.durationMs)
      return snapTime(ms, { points, gridOriginMs: 0, pxPerSecond: px }).ms
    }
    const move = (e: globalThis.PointerEvent) => {
      const t = timeAt(e.clientX)
      if (mode === "pending-range" && Math.abs(e.clientX - startX) > RANGE_START_PX) mode = "range"
      if (mode === "scrub") clock.seek(t)
      else if (mode === "range") {
        clock.setRange({ startMs: snapped(startT, e.altKey), endMs: snapped(t, e.altKey) })
      } else if (mode === "edge" && fixedEdge !== undefined) {
        clock.setRange({ startMs: fixedEdge, endMs: snapped(t, e.altKey) })
      }
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      if (mode === "pending-range") clock.seek(startT)
      if (mode === "range") clock.setLooping(true)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
  }

  const onScroll = () => {
    const scroller = scrollerRef.current
    if (!scroller) return
    setViewport((v) =>
      v.scrollLeft === scroller.scrollLeft ? v : { ...v, scrollLeft: scroller.scrollLeft }
    )
    if (headsRef.current) headsRef.current.style.transform = `translateY(${-scroller.scrollTop}px)`
  }

  return (
    <section
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn("@container flex h-full min-h-0 flex-col", className)}
    >
      <TimelineToolbar
        clock={clock}
        durationMs={data.durationMs}
        pxPerSecond={px}
        onZoomIn={onZoomIn}
        onZoomOut={onZoomOut}
        onFit={onFit}
        snap={snap}
        onSnapChange={onSnapChange}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        editable={editable}
        actions={actions}
      />
      <div className="flex min-h-0 flex-1">
        {/* 轨道头：横向滚动时固定，纵向随轨道滚动 */}
        <div className="@md:w-[88px] w-10 shrink-0 overflow-hidden border-r">
          <div className="border-b" style={{ height: RULER_HEIGHT_PX }} />
          <div ref={headsRef}>
            {data.tracks.map((track) => {
              const Icon = TRACK_ICONS[track.icon]
              return (
                <div
                  key={track.id}
                  className="flex items-center gap-1.5 border-border/60 border-b px-2 text-muted-foreground text-xs"
                  style={{ height: track.heightPx }}
                >
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="@md:inline hidden truncate">{track.label}</span>
                  {track.busy ? (
                    <Loader2
                      className="ml-auto size-3 shrink-0 animate-spin text-primary"
                      aria-label={`${track.label}有任务进行中`}
                    />
                  ) : track.error ? (
                    <span
                      role="img"
                      aria-label={`${track.label}有任务失败`}
                      className="ml-auto size-1.5 shrink-0 rounded-full bg-destructive"
                    />
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
        <div
          ref={scrollerRef}
          onScroll={onScroll}
          onTouchMove={() => {
            userScrolled.current = true
          }}
          className="relative min-w-0 flex-1 overflow-auto"
        >
          <div
            ref={contentRef}
            onPointerDown={onPointerDown}
            className="relative min-w-full select-none"
            style={{ width: contentWidth }}
          >
            <TimeRuler
              pxPerSecond={px}
              offsetPx={OFFSET_PX}
              durationMs={data.durationMs}
              viewStartMs={view.startMs}
              viewEndMs={view.endMs}
              snapMs={snapGuide}
            />
            {data.tracks.map((track, i) => (
              <TrackRow
                key={track.id}
                track={track}
                trackIndex={i}
                pxPerSecond={px}
                offsetPx={OFFSET_PX}
                selection={selection}
                playingPage={playingPage}
                dimFromMs={drag ? drag.handle.anchorMs : null}
                drag={drag}
                onSelect={selectClip}
                onLoop={loopClip}
                onHandlePointerDown={onHandlePointerDown}
                onHandleKeyDown={onHandleKeyDown}
              />
            ))}
            {/* 页分隔线：贯穿各轨道 */}
            {data.pageStarts.map((start) => (
              <span
                key={start}
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 w-px bg-border"
                style={{ left: OFFSET_PX + msToPx(start, px), top: RULER_HEIGHT_PX }}
              />
            ))}
            <RangeOverlay clock={clock} pxPerSecond={px} offsetPx={OFFSET_PX} />
            {snapGuide !== null && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-primary/70"
                style={{ left: OFFSET_PX + msToPx(snapGuide, px) }}
              />
            )}
            <Playhead
              clock={clock}
              pxPerSecond={px}
              offsetPx={OFFSET_PX}
              durationMs={data.durationMs}
              hidden={drag !== null}
              describe={describeTime}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
