/**
 * 时间线片段与裁剪手柄（AAF-145 #14503）：
 * - ClipView：片段外观（实心、估算虚线、只画边框、过期斜纹、占位）、序号与文字、角标、字刻度、简易音量条，
 *   选中 ring、正在播放底色、忙碌覆盖（流光，减弱动效时静止）与失败图标；role=option，键盘由轨道统一处理；
 * - ClipHandleView：右缘的竖条手柄（移植自 Kokonut UI Clip Trimmer 的手柄外观与键盘微调，MIT），
 *   role=slider，命中区 12px、触屏 24px；拖动与键盘由 use-clip-drag 处理。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { CircleCheck, Loader2, PenLine, RotateCcw, TriangleAlert } from "lucide-react"
import type { KeyboardEvent, PointerEvent } from "react"
import { cn } from "../../core/cn"
import { formatSeconds } from "../../core/timeline/format"
import type { Clip, ClipBadge, ClipHandle } from "../../core/timeline/model"
import { msToPx } from "../../core/timeline/zoom"
import { LevelBars } from "./LevelBars"

/** 放大到每秒至少这么多像素时画字刻度 */
const MARKS_MIN_PX_PER_SECOND = 80
/** 片段宽度至少这么多像素时显示文字 */
const LABEL_MIN_PX = 40

const BADGE_TONES: Record<ClipBadge["tone"], string> = {
  muted: "text-muted-foreground",
  success: "text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-destructive"
}

function BadgeIcon({ badge }: { badge: ClipBadge }) {
  const className = cn("size-3 shrink-0", BADGE_TONES[badge.tone])
  switch (badge.icon) {
    case "pen":
      return <PenLine className={className} aria-label={badge.label} />
    case "check":
      return <CircleCheck className={className} aria-label={badge.label} />
    case "rotate":
      return <RotateCcw className={className} aria-label={badge.label} />
    case "alert":
      return <TriangleAlert className={className} aria-label={badge.label} />
    default:
      return (
        <span
          role="img"
          aria-label={badge.label}
          title={badge.label}
          className={cn("size-1.5 shrink-0 rounded-full bg-current", BADGE_TONES[badge.tone])}
        />
      )
  }
}

const TONE_STYLES: Record<Clip["tone"], string> = {
  solid: "border-border bg-muted",
  estimated: "border-muted-foreground/50 border-dashed bg-transparent",
  outline: "border-primary/40 bg-transparent",
  stale:
    "border-amber-500/60 bg-[repeating-linear-gradient(135deg,rgb(245_158_11/0.25)_0_4px,transparent_4px_8px)]",
  placeholder: "border-muted-foreground/30 border-dashed bg-transparent"
}

export interface ClipViewProps {
  clip: Clip
  pxPerSecond: number
  heightPx: number
  selected: boolean
  playing: boolean
  tabbable: boolean
  /** 拖动预览中，本片段在被改的位置之后（半透明） */
  dimmed: boolean
  /** 本页在这条轨道上的第一个片段：忙碌时在起点转圈 */
  firstOfPage: boolean
  trackIndex: number
  onSelect: (clip: Clip) => void
  onLoop: (clip: Clip) => void
}

export function ClipView({
  clip,
  pxPerSecond,
  heightPx,
  selected,
  playing,
  tabbable,
  dimmed,
  firstOfPage,
  trackIndex,
  onSelect,
  onLoop
}: ClipViewProps) {
  const left = msToPx(clip.startMs, pxPerSecond)
  const width = Math.max(2, msToPx(clip.endMs - clip.startMs, pxPerSecond))
  const wide = width >= LABEL_MIN_PX
  const marks = pxPerSecond >= MARKS_MIN_PX_PER_SECOND ? clip.marks : undefined
  return (
    <div
      role="option"
      id={`timeline-clip-${clip.id}`}
      aria-selected={selected}
      aria-label={clip.ariaLabel}
      aria-busy={clip.busy || undefined}
      tabIndex={tabbable ? 0 : -1}
      data-timeline-clip=""
      data-track-index={trackIndex}
      data-start={clip.startMs}
      data-end={clip.endMs}
      // 点片段只选中，不刮擦（轨道空白处的按下才刮擦）
      onPointerDown={(event: PointerEvent) => event.stopPropagation()}
      onClick={() => onSelect(clip)}
      onDoubleClick={() => onLoop(clip)}
      // 键盘由轨道统一处理（listbox），这里只阻止 option 被当作无键盘交互的静态元素
      onKeyDown={() => undefined}
      title={clip.error ?? undefined}
      className={cn(
        "absolute top-0.5 cursor-pointer overflow-hidden rounded-sm border text-[11px] outline-none transition-opacity",
        "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50",
        TONE_STYLES[clip.tone],
        playing && "bg-primary/10",
        selected && "ring-2 ring-primary",
        dimmed && "opacity-60"
      )}
      style={{ left, width, height: heightPx - 4 }}
    >
      {clip.level !== undefined && clip.tone === "solid" && <LevelBars level={clip.level} />}
      {clip.index !== undefined && (
        <span className="absolute top-0.5 left-1 text-muted-foreground tabular-nums">
          {clip.index}
        </span>
      )}
      {wide && clip.label && (
        <span
          className={cn(
            "absolute inset-x-1 truncate",
            clip.index !== undefined ? "top-0.5 left-5" : "top-1/2 -translate-y-1/2",
            (clip.tone === "estimated" || clip.tone === "placeholder") && "text-muted-foreground",
            clip.tone === "stale" && "text-amber-700 dark:text-amber-300"
          )}
        >
          {clip.label}
        </span>
      )}
      {wide && clip.meta && (
        <span className="absolute right-1 bottom-0.5 text-muted-foreground tabular-nums">
          {clip.meta}
        </span>
      )}
      {clip.badges && clip.badges.length > 0 && (
        <span className="absolute top-0.5 right-1 flex items-center gap-0.5">
          {clip.badges.map((badge) => (
            <BadgeIcon key={`${badge.icon}-${badge.label}`} badge={badge} />
          ))}
        </span>
      )}
      {marks?.atMs.map((at) => (
        <span
          key={at}
          aria-hidden="true"
          className={cn(
            "absolute bottom-0 h-1.5 w-px bg-foreground/50",
            marks.approximate && "bg-foreground/25"
          )}
          style={{ left: msToPx(at - clip.startMs, pxPerSecond) }}
        />
      ))}
      {clip.busy && (
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center bg-background/60 motion-safe:animate-pulse"
        >
          {firstOfPage && <Loader2 className="ml-0.5 size-3 animate-spin text-primary" />}
        </span>
      )}
      {clip.error && !clip.busy && (
        <TriangleAlert
          className="absolute top-1/2 left-0.5 size-3 -translate-y-1/2 text-destructive"
          aria-label={`失败：${clip.error}`}
        />
      )}
    </div>
  )
}

/** 手柄读数：「停顿 0.8 秒（+0.3）」「本页 40.0 秒」「尾部停顿 0.5 秒」 */
export function handleReadout(handle: ClipHandle, valueMs: number): string {
  const value = `${formatSeconds(valueMs)} 秒`
  const delta = valueMs - handle.edit.valueMs
  const diff = delta === 0 ? "" : `（${delta > 0 ? "+" : "−"}${formatSeconds(Math.abs(delta))}）`
  switch (handle.valueKind) {
    case "duration":
      return `本页 ${value}${diff}`
    case "tail-pause":
      return `尾部停顿 ${value}${diff}`
    default:
      return `停顿 ${value}${diff}`
  }
}

export interface ClipHandleViewProps {
  handle: ClipHandle
  /** 拖动中的值；没有拖动时为 null */
  dragValueMs: number | null
  pxPerSecond: number
  heightPx: number
  onPointerDown: (event: PointerEvent<HTMLDivElement>, handle: ClipHandle) => void
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>, handle: ClipHandle) => void
}

export function ClipHandleView({
  handle,
  dragValueMs,
  pxPerSecond,
  heightPx,
  onPointerDown,
  onKeyDown
}: ClipHandleViewProps) {
  const valueMs = dragValueMs ?? handle.edit.valueMs
  const x = msToPx(handle.anchorMs + valueMs, pxPerSecond)
  const readout = handleReadout(handle, valueMs)
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={handle.ariaLabel}
      aria-valuemin={handle.minMs}
      aria-valuemax={handle.maxMs}
      aria-valuenow={valueMs}
      aria-valuetext={readout}
      aria-orientation="horizontal"
      data-timeline-handle=""
      onPointerDown={(event) => onPointerDown(event, handle)}
      onKeyDown={(event) => onKeyDown(event, handle)}
      className="group/handle absolute top-0 z-10 flex pointer-coarse:w-6 w-3 -translate-x-1/2 cursor-ew-resize touch-none justify-center outline-none"
      style={{ left: x, height: heightPx }}
    >
      <span className="my-1 w-1 rounded-full bg-primary opacity-70 group-hover/handle:opacity-100 group-focus-visible/handle:opacity-100 group-focus-visible/handle:ring-2 group-focus-visible/handle:ring-ring/50" />
      {dragValueMs !== null && (
        <span className="pointer-events-none absolute bottom-full mb-1 whitespace-nowrap rounded bg-foreground px-1.5 py-0.5 text-[11px] text-background tabular-nums">
          {readout}
        </span>
      )}
    </div>
  )
}
