/**
 * 预览轨道头部的公共控件（AAF-145 多页预览与 AAF-148 视频列表共用）：
 * 显示方式「浮层 / 嵌入」切换（值存个人偏好 rail-mode.ts）与圆形图标按钮样式。不依赖 react-pdf。
 *
 * @example
 * const [mode, setMode] = useRailMode()
 * <RailModeToggle mode={mode} onChange={setMode} label="视频列表显示方式" />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { cn } from "../core/cn"
import type { RailMode } from "./rail-mode"

/** 头部圆形图标按钮的样式 */
export const RAIL_HEADER_BUTTON =
  "grid size-7 cursor-pointer place-items-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"

const MODE_OPTIONS: { value: RailMode; label: string }[] = [
  { value: "overlay", label: "浮层" },
  { value: "embed", label: "嵌入" }
]

/** 显示方式切换：浮层 / 嵌入 */
export function RailModeToggle({
  mode,
  onChange,
  label
}: {
  mode: RailMode
  onChange: (mode: RailMode) => void
  /** 无障碍名称 */
  label: string
}) {
  return (
    <fieldset
      aria-label={label}
      className="flex w-fit items-center rounded-full border p-0.5 text-xs"
    >
      {MODE_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={mode === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "cursor-pointer whitespace-nowrap rounded-full px-2 py-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
            mode === option.value && "bg-accent text-foreground"
          )}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  )
}
