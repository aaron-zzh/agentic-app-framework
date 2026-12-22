/**
 * 审核页卡（AAF-144 #14418，见 ui-design.md「页卡条」）：页号、审核状态、缩略图（整页图背景时，进入可见区才加载）、
 * 风险图标（至多 3 个 +N）、估算 / 目标秒数；讲稿任务进行中时盖半透明层与转圈，失败时右上换为红色警示。
 * 由 PageCardStrip 管理焦点与选中（roving tabindex），卡片本身不是按钮，键盘交给页卡条。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Circle, CircleCheck, Loader2, RotateCcw, TriangleAlert } from "lucide-react"
import { type RefObject, useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import type { AssetRef } from "../sense-ui/core/model/content.schema"
import { RiskBadge } from "./RiskBadge"
import { type ReviewRow, rowLabel } from "./review-rows"
import { riskName, TONE_TEXT } from "./risk-meta"

/** 页卡 DOM id：属性区「返回」后把焦点还给原卡片 */
export function pageCardId(docUid: string, index: number): string {
  return `sdoc-review-card-${docUid}-${index}`
}

/** 缩略图地址：卡片进入可见区附近才经 AssetResolver 取地址（剪辑页签的浏览视图共用，AAF-145） */
export function useThumbUrl(
  ref: AssetRef | undefined,
  target: RefObject<HTMLElement | null>
): string | null {
  const { assets } = useSdocRuntime()
  const [visible, setVisible] = useState(false)
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    const element = target.current
    if (!ref || !element || visible) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setVisible(true)
      },
      { rootMargin: "0px 256px" }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, target, visible])

  const source = ref?.source
  const id = ref?.id
  useEffect(() => {
    if (!visible || !source || !id) return
    let cancelled = false
    void assets.load({ source, id }).then((loaded) => {
      if (!cancelled) setUrl(loaded)
    })
    return () => {
      cancelled = true
    }
  }, [assets, visible, source, id])

  return url
}

function ApprovalIcon({ row }: { row: ReviewRow }) {
  if (row.failedTranscriptJob && !row.transcriptJob) {
    return (
      <TriangleAlert className="size-3.5 text-red-600 dark:text-red-400" aria-label="生成失败" />
    )
  }
  if (row.approval === "approved") {
    return <CircleCheck className={cn("size-3.5", TONE_TEXT.success)} aria-label="已通过" />
  }
  if (row.approval === "stale") {
    return (
      <RotateCcw className={cn("size-3.5", TONE_TEXT.warning)} aria-label="已改稿，待重新通过" />
    )
  }
  if (row.approval === "pending") {
    return <Circle className="size-3.5 text-muted-foreground" aria-label="待审核" />
  }
  return null
}

interface PageCardProps {
  docUid: string
  row: ReviewRow
  selected: boolean
  /** 画板正在播放的页 */
  playing: boolean
  /** roving tabindex：只有一张卡可经 Tab 进入 */
  tabbable: boolean
  onSelect: () => void
  onFocusCard: () => void
}

export function PageCard({
  docUid,
  row,
  selected,
  playing,
  tabbable,
  onSelect,
  onFocusCard
}: PageCardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const thumb = useThumbUrl(row.thumb, ref)
  const shown = row.risks.slice(0, 3)
  const more = row.risks.length - shown.length
  const busy = row.transcriptJob !== null

  // 选中卡片变化时滚到可见处
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ inline: "nearest", block: "nearest" })
  }, [selected])

  return (
    <div
      ref={ref}
      id={pageCardId(docUid, row.index)}
      role="option"
      aria-selected={selected}
      aria-busy={busy || undefined}
      aria-label={rowLabel(row, riskName)}
      tabIndex={tabbable ? 0 : -1}
      onClick={onSelect}
      onFocus={onFocusCard}
      // 键盘由页卡条统一处理（listbox），这里只阻止 option 被当作无键盘交互的静态元素
      onKeyDown={() => undefined}
      className={cn(
        "relative flex w-32 shrink-0 cursor-pointer snap-start flex-col overflow-hidden rounded-md border bg-card text-left outline-none",
        "focus-visible:ring-2 focus-visible:ring-ring/50",
        selected && "ring-2 ring-primary",
        playing && "bg-primary/10"
      )}
    >
      <div className="relative h-[72px] bg-muted">
        {thumb ? (
          // biome-ignore lint/performance/noImgElement: 缩略图为 blob 或签名地址，next/image 不适用
          <img src={thumb} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-lg text-muted-foreground tabular-nums">
            {row.index + 1}
          </span>
        )}
        <span className="absolute top-1 left-1 rounded bg-background/80 px-1 text-[11px] tabular-nums">
          {row.index + 1}
        </span>
        <span className="absolute top-1 right-1 rounded-full bg-background/80 p-0.5">
          <ApprovalIcon row={row} />
        </span>
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center bg-background/60">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
          </span>
        )}
      </div>
      <div className="flex h-7 items-center justify-between gap-1 border-t px-1.5 text-[11px]">
        {row.hasTranscript ? (
          <>
            <span className="flex items-center gap-0.5">
              {shown.map((risk) => (
                <RiskBadge key={risk.code} risk={risk} compact />
              ))}
              {more > 0 && <span className="text-muted-foreground">+{more}</span>}
            </span>
            <span
              className={cn(
                "text-muted-foreground tabular-nums",
                row.overtime && TONE_TEXT.warning
              )}
            >
              {Math.round(row.estimatedSeconds)}/{row.targetSeconds} 秒
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">无讲稿</span>
        )}
      </div>
    </div>
  )
}
