/**
 * 目录滚轮：按目录文档的查询列出文档，一次显示五项，弧形排列，中间一项抬高放大，带一点立体感；
 * 每项是不透明的无边框卡片，阴影明显，只有中间（选中）项有一圈细边框；底板由弹出层提供。鼠标滚轮或方向键滚动，上下按钮也可翻页，点击卡片或在中间项按 Enter 打开。
 * 少于五项时居中显示，不能滚动；「标签」目录上方显示标签云，选中标签后只列带该标签的文档。
 * 由导航二级面板（弹出层）使用；画板里的目录用 DirectoryView 平铺列出。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronDown, ChevronUp } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type { SdocDocSummary } from "../data/fixtures"
import { useSdocDocs, useSdocTags } from "../data/queries"
import { getSdocIcon } from "../runtime/icons"
import type { DirectoryContent } from "../runtime/structure"
import { TagCloud } from "../tags/TagCloud"
import { useTagFilterStore } from "../tags/tag-filter-store"

/** 中间项上下各显示几项 */
const HALF = 2
/** 相邻两项的纵向间距（px），卡片高 56px */
const PITCH = 64
/** 滚轮累计多少像素滚动一项 */
const WHEEL_STEP = 60
/** 按与中间项的距离（0、1、2、3）取不透明度：卡片不透明，只有距离 3 的入场与出场隐藏位为 0 */
const OPACITY = [1, 1, 1, 0]

/** 中间项可取的索引范围：不足一屏时固定居中，否则首尾项也能滚到第 3 位 */
function indexRange(count: number): [number, number] {
  if (count < HALF * 2 + 1) {
    const middle = Math.max(0, Math.floor((count - 1) / 2))
    return [middle, middle]
  }
  return [HALF, count - 1 - HALF]
}

/**
 * 距中间项 d 位的卡片姿态：沿圆弧排列（越远越靠左、越靠后、越向后仰），中间项向前抬起。
 * 卡片的父元素需设置 perspective。
 */
function pose(d: number): React.CSSProperties {
  const a = Math.abs(d)
  const x = -a * 10
  const y = d * PITCH
  const z = d === 0 ? 28 : -a * 26
  return {
    transform: `translate3d(${x}px, calc(-50% + ${y}px), ${z}px) rotateX(${-d * 11}deg)`,
    opacity: OPACITY[a] ?? 0,
    zIndex: 10 - a,
    pointerEvents: a > HALF ? "none" : "auto"
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest("input, textarea, select") !== null)
  )
}

interface WheelProps {
  docs: SdocDocSummary[]
  /** 显示业务类型徽标（座舱定义文档用） */
  showType: boolean
  /** 不可打开（垃圾箱） */
  disabled: boolean
  onOpen: (doc: SdocDocSummary) => void
}

function Wheel({ docs, showType, disabled, onOpen }: WheelProps) {
  const [lo, hi] = indexRange(docs.length)
  const [index, setIndex] = useState(lo)
  const rootRef = useRef<HTMLDivElement>(null)
  const wheelAccRef = useRef(0)
  const scrollable = hi > lo

  const step = useCallback(
    (delta: number) => setIndex((i) => Math.min(hi, Math.max(lo, i + delta))),
    [lo, hi]
  )

  // 滚轮需要 preventDefault，React 的 onWheel 是被动监听，改用原生监听
  useEffect(() => {
    const root = rootRef.current
    if (!root || !scrollable) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      wheelAccRef.current += e.deltaY
      const steps = Math.trunc(wheelAccRef.current / WHEEL_STEP)
      if (steps !== 0) {
        wheelAccRef.current -= steps * WHEEL_STEP
        step(steps)
      }
    }
    root.addEventListener("wheel", onWheel, { passive: false })
    return () => root.removeEventListener("wheel", onWheel)
  }, [scrollable, step])

  // 方向键与 Enter：弹出层打开期间有效，输入框内不响应
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      if (e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault()
        step(-1)
      } else if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault()
        step(1)
      } else if (e.key === "Enter" && !disabled) {
        const doc = docs[index]
        if (doc) onOpen(doc)
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [step, docs, index, disabled, onOpen])

  const arrowClass =
    "flex size-7 items-center justify-center rounded-full bg-card text-muted-foreground shadow-md shadow-black/30 transition-colors hover:text-foreground disabled:opacity-30"

  return (
    <div ref={rootRef} className="flex flex-col items-center gap-1">
      <button
        type="button"
        aria-label="上一项"
        disabled={!scrollable || index <= lo}
        onClick={() => step(-1)}
        className={arrowClass}
      >
        <ChevronUp className="size-4" />
      </button>
      <ul
        aria-label="文档"
        className="relative w-64"
        style={{ height: PITCH * (HALF * 2 + 1), perspective: 900 }}
      >
        {docs.map((doc, i) => {
          const d = i - index
          if (Math.abs(d) > HALF + 1) return null
          const Icon = getSdocIcon(doc.icon ?? "square")
          return (
            <li
              key={doc.uid}
              aria-hidden={Math.abs(d) > HALF}
              className="absolute inset-x-0 top-1/2 transition-[transform,opacity] duration-300 ease-out"
              style={pose(d)}
            >
              <button
                type="button"
                disabled={disabled}
                tabIndex={d === 0 ? 0 : -1}
                onClick={() => onOpen(doc)}
                className={cn(
                  "flex h-14 w-full items-center gap-3 rounded-2xl px-3 text-left transition-colors disabled:cursor-default",
                  d === 0
                    ? "bg-popover shadow-2xl shadow-black/50 ring-1 ring-primary/40"
                    : "bg-card shadow-black/30 shadow-lg hover:bg-accent",
                  disabled && "opacity-70"
                )}
              >
                <Icon className={cn("size-5 shrink-0", d === 0 ? "text-primary" : "opacity-70")} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate font-medium text-sm">{doc.title}</span>
                    {showType && doc.typeName && (
                      <span className="shrink-0 rounded bg-muted px-1 text-[10px] text-muted-foreground">
                        {doc.typeName}
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-muted-foreground text-xs">
                    {doc.summary}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        aria-label="下一项"
        disabled={!scrollable || index >= hi}
        onClick={() => step(1)}
        className={arrowClass}
      >
        <ChevronDown className="size-4" />
      </button>
    </div>
  )
}

interface DirectoryWheelProps {
  content: DirectoryContent
  onOpen: (doc: SdocDocSummary) => void
}

export function DirectoryWheel({ content, onOpen }: DirectoryWheelProps) {
  const { section } = content.list
  const { data: allDocs, isLoading } = useSdocDocs({ section })
  const { data: tags = [] } = useSdocTags()
  const selectedTag = useTagFilterStore((s) => s.selectedTag)
  const selectTag = useTagFilterStore((s) => s.selectTag)
  const tag = section === "tags" ? selectedTag : null
  const docs = (tag ? allDocs?.filter((doc) => doc.tags.includes(tag)) : allDocs) ?? []
  const glass = "rounded-2xl bg-card shadow-lg shadow-black/30"

  return (
    <div className="flex flex-col items-center gap-2">
      {content.note && (
        <p className={cn(glass, "max-w-64 px-3 py-2 text-center text-muted-foreground text-xs")}>
          {content.note}
        </p>
      )}
      {section === "tags" && (
        <div className={cn(glass, "max-h-28 w-64 overflow-y-auto p-3")}>
          <TagCloud tags={tags} selected={selectedTag} onSelect={selectTag} />
        </div>
      )}
      {isLoading ? (
        <Skeleton className="h-56 w-64 rounded-2xl" />
      ) : docs.length === 0 ? (
        <p className={cn(glass, "w-64 px-3 py-6 text-center text-muted-foreground text-sm")}>
          这里还没有文档
        </p>
      ) : (
        <Wheel
          // 换目录或换标签时从头开始
          key={`${section}:${tag ?? ""}`}
          docs={docs}
          showType={section === "system"}
          disabled={section === "trash"}
          onOpen={onOpen}
        />
      )}
    </div>
  )
}
