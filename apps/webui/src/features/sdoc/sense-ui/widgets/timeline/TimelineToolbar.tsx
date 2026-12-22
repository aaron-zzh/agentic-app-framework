/**
 * 时间线工具栏（AAF-145 #14503）：左组为播放 / 暂停、时间（点击可输入「1:05」回车跳转）、循环、缩放（− 适合 +）、吸附、撤销 / 重做；
 * 右侧插槽放类型相关操作（如演示的起草讲稿、配音）。浏览模式下右侧提示「切换到编辑模式后可调整」。
 * 不可用的按钮保持可聚焦（aria-disabled），悬停或聚焦时提示原因，读屏经 aria-describedby 读到同一句。
 * 语义组件自带样式，不依赖宿主组件库；提示用 base-ui Tooltip。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Tooltip } from "@base-ui/react/tooltip"
import { Magnet, Minus, Pause, Play, Plus, Redo2, Repeat, Undo2 } from "lucide-react"
import { type ReactNode, useId, useState } from "react"
import { cn } from "../../core/cn"
import { type TimelineClock, useClockSelector, useClockTime } from "../../core/timeline/clock"
import { formatClock, parseClock } from "../../core/timeline/format"

/** 工具栏按钮：有原因时不可用但可聚焦，提示原因；pressed 为切换按钮 */
function ToolButton({
  label,
  tip,
  reason,
  pressed,
  onClick,
  children,
  className
}: {
  label: string
  /** 悬停提示；省略时用 label */
  tip?: string
  /** 不可用的原因；为 null 或省略时可用 */
  reason?: string | null
  pressed?: boolean
  onClick: () => void
  children: ReactNode
  className?: string
}) {
  const id = useId()
  const disabled = Boolean(reason)
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={
          <button
            type="button"
            aria-label={label}
            aria-pressed={pressed}
            aria-disabled={disabled || undefined}
            aria-describedby={disabled ? id : undefined}
            onClick={() => {
              if (!disabled) onClick()
            }}
            className={cn(
              "inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-md px-1.5 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50",
              pressed && "bg-accent text-foreground",
              disabled && "cursor-not-allowed opacity-50",
              className
            )}
          />
        }
      >
        {children}
        {disabled && (
          <span id={id} className="sr-only">
            {reason}
          </span>
        )}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner side="top" sideOffset={4} className="isolate z-50">
          <Tooltip.Popup className="rounded-md bg-foreground px-2 py-1 text-background text-xs">
            {reason ?? tip ?? label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** 时间读数：只有它随每帧重渲染；点击变为输入框，回车跳转 */
function TimeReadout({ clock, durationMs }: { clock: TimelineClock; durationMs: number }) {
  const t = useClockTime(clock)
  const [draft, setDraft] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  if (draft !== null) {
    return (
      <input
        aria-label="跳转到时刻"
        aria-invalid={invalid || undefined}
        // biome-ignore lint/a11y/noAutofocus: 点击读数后直接输入时刻
        autoFocus
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value)
          setInvalid(false)
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === "Escape") setDraft(null)
          if (event.key !== "Enter") return
          const ms = parseClock(draft)
          if (ms === null) {
            setInvalid(true)
            return
          }
          clock.seek(ms)
          setDraft(null)
        }}
        className={cn(
          "h-7 w-24 rounded-md border bg-background px-1.5 text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          invalid && "border-destructive"
        )}
      />
    )
  }
  return (
    <button
      type="button"
      aria-label={`当前 ${formatClock(t)}，共 ${formatClock(durationMs)}，点击输入时刻跳转`}
      onClick={() => setDraft(formatClock(t))}
      className="h-7 rounded-md px-1.5 text-xs tabular-nums hover:bg-accent"
    >
      {formatClock(t)} / {formatClock(durationMs)}
    </button>
  )
}

export interface TimelineToolbarProps {
  clock: TimelineClock
  durationMs: number
  pxPerSecond: number
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  snap: boolean
  onSnapChange: (snap: boolean) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  /** 编辑模式；浏览时提示切换到编辑模式 */
  editable: boolean
  /** 右侧插槽：类型相关的操作 */
  actions?: ReactNode
}

export function TimelineToolbar({
  clock,
  durationMs,
  pxPerSecond,
  onZoomIn,
  onZoomOut,
  onFit,
  snap,
  onSnapChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  editable,
  actions
}: TimelineToolbarProps) {
  const playing = useClockSelector(clock, (s) => s.playing)
  const hasRange = useClockSelector(clock, (s) => s.range !== null)
  const looping = useClockSelector(clock, (s) => s.looping)
  const zoomTip = `每秒 ${Math.round(pxPerSecond)} px`
  return (
    <div className="@container flex h-9 shrink-0 items-center gap-1 border-b px-2">
      <ToolButton
        label={playing ? "暂停" : "播放"}
        pressed={playing}
        onClick={() => (clock.playing ? clock.pause() : clock.play())}
      >
        {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
      </ToolButton>
      <TimeReadout clock={clock} durationMs={durationMs} />
      <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
      <ToolButton
        label="循环播放选区"
        pressed={looping}
        reason={hasRange ? null : "在时间尺上拖出一段即可循环播放"}
        onClick={() => clock.setLooping(!looping)}
      >
        <Repeat className="size-3.5" />
      </ToolButton>
      <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
      <ToolButton label="缩小" tip={zoomTip} onClick={onZoomOut}>
        <Minus className="size-3.5" />
      </ToolButton>
      <ToolButton label="适合" tip={zoomTip} onClick={onFit}>
        适合
      </ToolButton>
      <ToolButton label="放大" tip={zoomTip} onClick={onZoomIn}>
        <Plus className="size-3.5" />
      </ToolButton>
      <ToolButton
        label="吸附"
        tip="吸附整秒与句边界；拖动时按住 Alt 临时反转"
        pressed={snap}
        onClick={() => onSnapChange(!snap)}
      >
        <Magnet className="size-3.5" />
      </ToolButton>
      <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
      <ToolButton label="撤销" reason={canUndo ? null : "没有可撤销的时间修改"} onClick={onUndo}>
        <Undo2 className="size-3.5" />
      </ToolButton>
      <ToolButton label="重做" reason={canRedo ? null : "没有可重做的修改"} onClick={onRedo}>
        <Redo2 className="size-3.5" />
      </ToolButton>
      <div className="ml-auto flex min-w-0 items-center gap-1">
        {!editable && (
          <span className="@2xl:inline hidden truncate text-muted-foreground text-xs">
            切换到编辑模式后可调整
          </span>
        )}
        {actions}
      </div>
    </div>
  )
}
