/**
 * 命令行上方的命令面板：分组列出可选项，命中的字符加粗，选中行高亮，末尾显示快捷输入或执行结果；
 * 内容变化时高度弹性过渡，选中行始终滚动在可见范围内；底部是按键提示。
 * 外观与交互参考 Kokonut UI Action Search Bar（MIT），按本项目主题色自行实现。
 * 只管呈现：焦点留在命令行输入框（组合框 + aria-activedescendant），方向键与回车由命令行处理。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { animate, useReducedMotion } from "framer-motion"
import { Check } from "lucide-react"
import { type ReactNode, useLayoutEffect, useRef } from "react"
import { cn } from "@/lib/utils"

export interface PaletteRow {
  key: string
  label: string
  icon: ReactNode
  /** 命中字符的下标，加粗显示 */
  matches: number[]
  /** 名称后的弱化说明，如输入语法的含义 */
  description?: string
  /** 行尾的快捷输入，如 /guide */
  hint?: string
}

export interface PaletteSection {
  key: string
  label: string
  rows: PaletteRow[]
}

export interface CommandPaletteProps {
  /** 列表的 id；行的 id 为 `${id}-${row.key}`，供输入框的 aria-activedescendant 引用 */
  id: string
  sections: PaletteSection[]
  activeKey: string | undefined
  /** 刚执行的行，行尾显示对勾 */
  doneKey?: string
  /** 没有结果时显示的查询 */
  query: string
  onHover: (key: string) => void
  onChoose: (key: string) => void
}

export function paletteOptionId(listId: string, key: string) {
  return `${listId}-${key}`
}

function Highlighted({ text, matches }: { text: string; matches: number[] }) {
  if (matches.length === 0) return <>{text}</>
  const hit = new Set(matches)
  const parts: { start: number; text: string; on: boolean }[] = []
  for (let i = 0; i < text.length; i++) {
    const on = hit.has(i)
    const last = parts.at(-1)
    if (last && last.on === on) last.text += text[i]
    else parts.push({ start: i, text: text[i] ?? "", on })
  }
  return (
    <>
      {parts.map((part) =>
        part.on ? (
          <b key={part.start} className="font-semibold text-foreground">
            {part.text}
          </b>
        ) : (
          <span key={part.start}>{part.text}</span>
        )
      )}
    </>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 font-sans text-[11px] text-muted-foreground">
      {children}
    </kbd>
  )
}

export function CommandPalette({
  id,
  sections,
  activeKey,
  doneKey,
  query,
  onHover,
  onChoose
}: CommandPaletteProps) {
  const reduced = useReducedMotion() === true
  const bodyRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const empty = sections.every((section) => section.rows.length === 0)

  // 内容高度变化（筛选、最近使用出现）时弹性过渡到新高度；首次直接到位
  useLayoutEffect(() => {
    const body = bodyRef.current
    const content = contentRef.current
    if (!body || !content) return
    let controls: ReturnType<typeof animate> | undefined
    let first = true
    const fitHeight = () => {
      const height = `${content.offsetHeight}px`
      controls?.stop()
      if (first || reduced) body.style.height = height
      else controls = animate(body, { height }, { type: "spring", bounce: 0, duration: 0.3 })
      first = false
    }
    fitHeight()
    const observer = new ResizeObserver(fitHeight)
    observer.observe(content)
    return () => {
      observer.disconnect()
      controls?.stop()
    }
  }, [reduced])

  // 选中行保持在列表的滚动范围内（只滚列表，不滚页面）
  // biome-ignore lint/correctness/useExhaustiveDependencies: sections 变化时行位置改变，需重新对齐
  useLayoutEffect(() => {
    const list = listRef.current
    const row = activeKey ? document.getElementById(paletteOptionId(id, activeKey)) : null
    if (!list || !row) return
    const top = row.offsetTop
    const bottom = top + row.offsetHeight
    if (top < list.scrollTop + 6) list.scrollTop = top - 30
    else if (bottom > list.scrollTop + list.clientHeight - 6) {
      list.scrollTop = bottom - list.clientHeight + 6
    }
  }, [id, activeKey, sections])

  return (
    // 在面板内按下不夺走输入框的焦点
    <div
      role="presentation"
      onPointerDown={(e) => e.preventDefault()}
      className="absolute bottom-full left-0 mb-2 w-80 overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-[0_16px_40px_-16px_rgb(0_0_0/0.25)]"
    >
      <div ref={bodyRef} className="overflow-hidden">
        <div ref={contentRef}>
          <div
            ref={listRef}
            id={id}
            role="listbox"
            aria-label="命令"
            className="relative max-h-72 overflow-y-auto overscroll-contain p-1.5"
          >
            {sections.map((section) =>
              section.rows.length === 0 ? null : (
                // biome-ignore lint/a11y/useSemanticElements: listbox 内的分组必须是 role=group，不能用 fieldset
                <div key={section.key} role="group" aria-labelledby={`${id}-group-${section.key}`}>
                  <div
                    id={`${id}-group-${section.key}`}
                    role="presentation"
                    className="px-2 pt-2 pb-1 font-medium text-[11px] text-muted-foreground"
                  >
                    {section.label}
                  </div>
                  {section.rows.map((row) => (
                    <PaletteOption
                      key={row.key}
                      id={paletteOptionId(id, row.key)}
                      row={row}
                      active={row.key === activeKey}
                      done={row.key === doneKey}
                      onHover={onHover}
                      onChoose={onChoose}
                    />
                  ))}
                </div>
              )
            )}
          </div>
          {empty && (
            <p className="px-3 pt-1 pb-5 text-center text-muted-foreground text-sm">
              没有与「{query}」匹配的命令
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t px-3 py-2 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          <span className="mr-1.5">选择</span>
          <Kbd>↵</Kbd>
          <span>执行</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>esc</Kbd>
          <span>关闭</span>
        </span>
      </div>
    </div>
  )
}

function PaletteOption({
  id,
  row,
  active,
  done,
  onHover,
  onChoose
}: {
  id: string
  row: PaletteRow
  active: boolean
  done: boolean
  onHover: (key: string) => void
  onChoose: (key: string) => void
}) {
  return (
    // biome-ignore lint/a11y/useFocusableInteractive: 组合框模式，焦点留在输入框（aria-activedescendant）
    // biome-ignore lint/a11y/useKeyWithClickEvents: 按键由命令行输入框处理
    <div
      id={id}
      role="option"
      aria-selected={active}
      onClick={() => onChoose(row.key)}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse" && !active) onHover(row.key)
      }}
      className="group/row flex h-9 cursor-default items-center gap-2.5 rounded-md px-2 text-foreground/80 text-sm aria-selected:bg-accent aria-selected:text-accent-foreground"
    >
      <span
        aria-hidden="true"
        className="flex size-4 shrink-0 items-center justify-center text-muted-foreground group-aria-selected/row:text-foreground [&_svg]:size-4"
      >
        {row.icon}
      </span>
      <span className="min-w-0 flex-1 truncate">
        <Highlighted text={row.label} matches={row.matches} />
        {row.description && (
          <span className="ml-2 text-muted-foreground text-xs">{row.description}</span>
        )}
      </span>
      <span className={cn("flex shrink-0 items-center", !done && !row.hint && "hidden")}>
        {done ? (
          <Check aria-hidden="true" className="size-4 text-foreground" />
        ) : (
          <span className="font-mono text-muted-foreground text-xs">{row.hint}</span>
        )}
      </span>
    </div>
  )
}
