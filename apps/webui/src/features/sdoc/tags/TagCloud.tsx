/**
 * 标签云：按使用次数决定字号与颜色深浅，点击选中标签，再次点击取消。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { cn } from "@/lib/utils"

export interface TagCount {
  name: string
  count: number
}

interface TagCloudProps {
  tags: TagCount[]
  selected?: string | null
  onSelect?: (tag: string | null) => void
  className?: string
}

/** 字号区间（rem）与最低不透明度 */
const MIN_SIZE = 0.75
const MAX_SIZE = 1.5
const MIN_OPACITY = 0.55

export function TagCloud({ tags, selected, onSelect, className }: TagCloudProps) {
  if (tags.length === 0) return <p className="text-muted-foreground text-sm">暂无标签</p>

  const counts = tags.map((tag) => tag.count)
  const min = Math.min(...counts)
  const span = Math.max(1, Math.max(...counts) - min)
  // 按名称排序，避免高频标签全部挤在开头
  const ordered = [...tags].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"))

  return (
    <ul
      aria-label="标签云"
      className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1", className)}
    >
      {ordered.map((tag) => {
        const weight = (tag.count - min) / span
        const active = selected === tag.name
        return (
          <li key={tag.name}>
            <button
              type="button"
              onClick={() => onSelect?.(active ? null : tag.name)}
              aria-pressed={active}
              title={`${tag.name} · ${tag.count} 份`}
              className={cn(
                "rounded-md px-1 leading-tight transition-colors hover:text-primary",
                active ? "bg-primary/15 text-primary" : "text-foreground"
              )}
              style={{
                fontSize: `${MIN_SIZE + weight * (MAX_SIZE - MIN_SIZE)}rem`,
                opacity: active ? 1 : MIN_OPACITY + weight * (1 - MIN_OPACITY)
              }}
            >
              {tag.name}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
