/**
 * 同步讲稿 sense.synced-transcript：播放时讲稿跟着配音走（交互参考 Kokonut UI Synced Transcript，MIT）。
 * - 按页分段列出全部讲稿句子；已读到的字变深，未读到的字变浅，一块高亮在当前字词间滑动，换行时直接跳过去；
 * - 当前行保持在面板约三分之一高处；用户滚动后停止跟随，出现「回到当前」；
 * - 点任意字从那里播放，点段首时间从该页开始。
 * 时间只来自传入的时钟（与播放器同一个），字词与时间由 cueWords 给出（与字幕共用）。
 * 只有当前段随时间重绘，其余段落记忆化。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ArrowDown, ArrowUp } from "lucide-react"
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { cn } from "../core/cn"
import { type TimelineClock, useClockTime } from "../core/timeline/clock"
import { cueWords, type PagedTimeline } from "../core/timeline/paged-timeline"

/** 一个字词：全片开始时刻与全文序号 */
interface Word {
  text: string
  start: number
  index: number
}

/** 一页讲稿：段首时间与按句排列的字词 */
interface Segment {
  page: number
  start: number
  words: Word[]
}

const EASE = "cubic-bezier(0.23, 1, 0.32, 1)"

/** 按 cueWords 拆字词，换成全片时间与全文序号 */
function toSegments(timeline: PagedTimeline): Segment[] {
  let index = 0
  return timeline.pages.flatMap((page) => {
    if (page.cues.length === 0) return []
    const words = page.cues.flatMap((cue) =>
      cueWords(cue).map((word) => ({
        text: word.text,
        start: page.startMs + word.startMs,
        index: index++
      }))
    )
    return [{ page: page.index, start: page.startMs, words }]
  })
}

function timeText(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/** 段落需要知道的：全部读过、都没读到，或读到第几个字；前后段落得到常量，不随时间重绘 */
function paragraphActive(segment: number, current: number, active: number) {
  if (segment < current) return Number.MAX_SAFE_INTEGER
  return segment === current ? active : -1
}

const Paragraph = memo(function Paragraph({ words, active }: { words: Word[]; active: number }) {
  return (
    <>
      {words.map((word) => (
        <span
          key={word.index}
          data-index={word.index}
          className={cn(
            "transition-colors duration-150 ease-out",
            word.index <= active ? "text-foreground" : "text-muted-foreground/60"
          )}
        >
          {word.text}
        </span>
      ))}
    </>
  )
})

export interface SyncedTranscriptProps {
  timeline: PagedTimeline
  clock: TimelineClock
  /** 各页段首的标题，按页序；不给时为「第 N 页」 */
  titles?: (string | undefined)[]
  className?: string
}

export function SyncedTranscript({ timeline, clock, titles, className }: SyncedTranscriptProps) {
  const segments = useMemo(() => toSegments(timeline), [timeline])
  const flat = useMemo(() => segments.flatMap((segment) => segment.words), [segments])
  const [following, setFollowing] = useState(true)
  const [away, setAway] = useState<"up" | "down" | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const markRef = useRef<HTMLDivElement>(null)
  const lastTop = useRef<number | null>(null)
  const now = useClockTime(clock)

  // 最后一个已开始的字；当前时刻在某句之外（句间停顿、页尾）时仍停在上一个字
  let active = -1
  for (const word of flat) {
    if (word.start <= now) active = word.index
    else break
  }
  const activeSegment = segments.findIndex((segment) =>
    segment.words.some((word) => word.index === active)
  )

  const wordEl = useCallback(
    (index: number) => contentRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`),
    []
  )

  const scrollToWord = useCallback((el: HTMLElement, smooth: boolean) => {
    const box = scrollRef.current
    if (!box) return
    // 当前行保持在三分之一高处，像歌词
    const top =
      box.scrollTop +
      el.getBoundingClientRect().top -
      box.getBoundingClientRect().top -
      box.clientHeight / 3
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    box.scrollTo({ top, behavior: smooth && !reduce ? "smooth" : "auto" })
  }, [])

  // 一块高亮在字词间滑动；换到新的一行时不做动画，直接跳过去
  useLayoutEffect(() => {
    const mark = markRef.current
    const el = wordEl(active)
    if (!mark) return
    if (!el) {
      mark.style.opacity = "0"
      lastTop.current = null
      return
    }
    const sameLine = lastTop.current === el.offsetTop
    mark.style.transition = sameLine
      ? `transform 140ms ${EASE}, width 140ms ${EASE}, opacity 150ms ease-out`
      : "opacity 150ms ease-out"
    mark.style.transform = `translate(${el.offsetLeft - 2}px, ${el.offsetTop}px)`
    mark.style.width = `${el.offsetWidth + 4}px`
    mark.style.height = `${el.offsetHeight}px`
    mark.style.opacity = "1"
    if (!sameLine && following) scrollToWord(el, lastTop.current !== null)
    lastTop.current = el.offsetTop
  }, [active, following, scrollToWord, wordEl])

  // 用户滚走后，记下当前字在上方还是下方
  const checkAway = useCallback(() => {
    const box = scrollRef.current
    const el = wordEl(active)
    if (!(box && el) || following) {
      setAway(null)
      return
    }
    const word = el.getBoundingClientRect()
    const view = box.getBoundingClientRect()
    setAway(word.bottom < view.top ? "up" : word.top > view.bottom ? "down" : null)
  }, [active, following, wordEl])

  useEffect(() => {
    checkAway()
  }, [checkAway])

  const follow = () => {
    setFollowing(true)
    setAway(null)
    const el = wordEl(active)
    if (el) scrollToWord(el, true)
  }

  const seek = (ms: number) => {
    clock.seek(ms)
    setFollowing(true)
  }

  if (segments.length === 0) {
    return (
      <div
        className={cn(
          "flex items-center justify-center p-4 text-muted-foreground text-sm",
          className
        )}
      >
        还没有讲稿
      </div>
    )
  }

  return (
    <div className={cn("relative flex min-h-0 flex-col", className)}>
      <section
        ref={scrollRef}
        aria-label="讲稿"
        onScroll={checkAway}
        onWheel={() => setFollowing(false)}
        onTouchMove={() => setFollowing(false)}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-5 [mask-image:linear-gradient(to_bottom,transparent,black_20px,black_calc(100%-20px),transparent)]"
      >
        <div ref={contentRef} className="relative isolate">
          <div
            ref={markRef}
            aria-hidden
            className="pointer-events-none absolute top-0 left-0 -z-10 rounded-md bg-primary/10 opacity-0"
          />
          {segments.map((segment, i) => (
            <div key={segment.page} className={cn(i > 0 && "mt-5")}>
              <div className="mb-1 flex items-center gap-2 text-xs">
                <span className="font-medium">
                  {titles?.[segment.page] ?? `第 ${segment.page + 1} 页`}
                </span>
                <button
                  type="button"
                  aria-label={`从 ${timeText(segment.start)} 播放`}
                  onClick={() => seek(segment.start)}
                  className="rounded text-muted-foreground tabular-nums hover:text-foreground"
                >
                  {timeText(segment.start)}
                </button>
              </div>
              <button
                type="button"
                tabIndex={-1}
                onClick={(event) => {
                  const target = (event.target as HTMLElement).closest("[data-index]")
                  const index = Number(target?.getAttribute("data-index") ?? -1)
                  seek(index >= 0 ? (flat[index]?.start ?? segment.start) : segment.start)
                }}
                className="block cursor-pointer text-left text-[15px] leading-7"
              >
                <Paragraph
                  words={segment.words}
                  active={paragraphActive(i, activeSegment, active)}
                />
              </button>
            </div>
          ))}
        </div>
      </section>
      {/* 滚走后回到当前字 */}
      <button
        type="button"
        onClick={follow}
        tabIndex={away ? 0 : -1}
        className={cn(
          "absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 font-medium text-background text-xs shadow-sm transition-[opacity,translate] duration-200",
          away ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0"
        )}
        style={{ transitionTimingFunction: EASE }}
      >
        {away === "up" ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
        回到当前
      </button>
    </div>
  )
}
