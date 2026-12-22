/**
 * 审核页卡条（AAF-144 #14418）：横向 listbox，roving tabindex（整条只占一个 Tab 停靠点，停在选中卡，无选中时第一张）。
 * 键盘：← / → 移动焦点不改选中；Home / End 到首尾；Enter / Space 选中焦点所在卡；A 通过选中页；Esc 取消选中。
 * 选中变化且焦点在条内时，焦点跟到新选中卡（如「通过」后自动选中下一张）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { type KeyboardEvent, useEffect, useRef, useState } from "react"
import { PageCard, pageCardId } from "./PageCard"
import type { ReviewRow } from "./review-rows"

interface PageCardStripProps {
  docUid: string
  rows: ReviewRow[]
  selected: number | null
  playing: number | null
  onSelect: (index: number) => void
  onDeselect: () => void
  /** 快捷键 A：通过选中页 */
  onApproveSelected: () => void
}

export function PageCardStrip({
  docUid,
  rows,
  selected,
  playing,
  onSelect,
  onDeselect,
  onApproveSelected
}: PageCardStripProps) {
  const listRef = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState<number | null>(null)
  const indices = rows.map((row) => row.index)
  const tabbable =
    selected !== null && indices.includes(selected)
      ? selected
      : focused !== null && indices.includes(focused)
        ? focused
        : (indices[0] ?? null)

  const focusCard = (index: number) => {
    setFocused(index)
    document.getElementById(pageCardId(docUid, index))?.focus()
  }

  // 选中变化时焦点在条内：焦点跟到新选中卡
  useEffect(() => {
    if (selected === null) return
    const list = listRef.current
    if (!list?.contains(document.activeElement)) return
    document.getElementById(pageCardId(docUid, selected))?.focus()
  }, [selected, docUid])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const current = focused !== null && indices.includes(focused) ? focused : tabbable
    const position = current === null ? -1 : indices.indexOf(current)
    const go = (target: number | undefined) => {
      if (target === undefined) return
      event.preventDefault()
      focusCard(target)
    }
    switch (event.key) {
      case "ArrowRight":
        go(indices[Math.min(position + 1, indices.length - 1)])
        break
      case "ArrowLeft":
        go(indices[Math.max(position - 1, 0)])
        break
      case "Home":
        go(indices[0])
        break
      case "End":
        go(indices.at(-1))
        break
      case "Enter":
      case " ":
        if (current !== null) {
          event.preventDefault()
          onSelect(current)
        }
        break
      case "a":
      case "A":
        event.preventDefault()
        onApproveSelected()
        break
      case "Escape":
        if (selected !== null) {
          event.preventDefault()
          onDeselect()
        }
        break
    }
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-orientation="horizontal"
      aria-label="页卡"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="flex snap-x snap-proximity gap-2 overflow-x-auto px-3 pt-1 pb-2"
    >
      {rows.map((row) => (
        <PageCard
          key={row.index}
          docUid={docUid}
          row={row}
          selected={row.index === selected}
          playing={row.index === playing}
          tabbable={row.index === tabbable}
          onSelect={() => {
            setFocused(row.index)
            onSelect(row.index)
          }}
          onFocusCard={() => setFocused(row.index)}
        />
      ))}
    </div>
  )
}
