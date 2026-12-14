/**
 * 全屏分页容器：每页占满视口，滚轮、方向键、翻页键与上下滑动切换，带上下过渡动画与右侧页码点。
 *
 * @example
 * <FullPagePager
 *   pages={[
 *     { key: "hero", label: "首页", render: ({ next }) => <Hero onMore={next} /> },
 *     { key: "map", label: "知识地图", render: () => <MapSection /> }
 *   ]}
 * />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { AnimatePresence, motion } from "framer-motion"
import { useCallback, useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

export interface FullPageControls {
  index: number
  next: () => void
  prev: () => void
  goTo: (index: number) => void
}

export interface FullPage {
  key: string
  /** 页码点的提示文字 */
  label: string
  render: (controls: FullPageControls) => React.ReactNode
}

interface FullPagePagerProps {
  pages: FullPage[]
  className?: string
}

/** 两次翻页的最小间隔，避免触控板惯性滚动连续翻多页 */
const LOCK_MS = 900
const WHEEL_THRESHOLD = 20
const SWIPE_THRESHOLD = 50

const variants = {
  enter: (direction: number) => ({ y: direction > 0 ? "100%" : "-100%", opacity: 0.4 }),
  center: { y: "0%", opacity: 1 },
  exit: (direction: number) => ({ y: direction > 0 ? "-30%" : "30%", opacity: 0 })
}

export function FullPagePager({ pages, className }: FullPagePagerProps) {
  const [[index, direction], setPage] = useState<[number, number]>([0, 0])
  const lockedUntil = useRef(0)
  const touchStartY = useRef<number | null>(null)

  const goTo = useCallback(
    (target: number) => {
      const now = Date.now()
      if (now < lockedUntil.current) return
      const clamped = Math.max(0, Math.min(pages.length - 1, target))
      setPage(([current]) => {
        if (clamped === current) return [current, 0]
        lockedUntil.current = now + LOCK_MS
        return [clamped, clamped > current ? 1 : -1]
      })
    },
    [pages.length]
  )
  const next = useCallback(() => goTo(index + 1), [goTo, index])
  const prev = useCallback(() => goTo(index - 1), [goTo, index])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowDown", "PageDown", " "].includes(e.key)) {
        e.preventDefault()
        next()
      } else if (["ArrowUp", "PageUp"].includes(e.key)) {
        e.preventDefault()
        prev()
      } else if (e.key === "Home") goTo(0)
      else if (e.key === "End") goTo(pages.length - 1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [next, prev, goTo, pages.length])

  const onWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaY) < WHEEL_THRESHOLD) return
    if (e.deltaY > 0) next()
    else prev()
  }

  const page = pages[index]

  return (
    <div
      className={cn("relative h-dvh w-full overflow-hidden bg-background", className)}
      onWheel={onWheel}
      onTouchStart={(e) => {
        touchStartY.current = e.touches[0]?.clientY ?? null
      }}
      onTouchEnd={(e) => {
        const start = touchStartY.current
        const end = e.changedTouches[0]?.clientY
        touchStartY.current = null
        if (start === null || end === undefined || Math.abs(start - end) < SWIPE_THRESHOLD) return
        if (start > end) next()
        else prev()
      }}
    >
      <AnimatePresence initial={false} custom={direction}>
        {page && (
          <motion.section
            key={page.key}
            aria-label={page.label}
            custom={direction}
            variants={variants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0"
          >
            {page.render({ index, next, prev, goTo })}
          </motion.section>
        )}
      </AnimatePresence>

      <nav
        aria-label="页码"
        className="absolute top-1/2 right-5 z-20 flex -translate-y-1/2 flex-col gap-3"
      >
        {pages.map((p, i) => (
          <button
            key={p.key}
            type="button"
            aria-label={p.label}
            aria-current={i === index ? "true" : undefined}
            onClick={() => goTo(i)}
            className={cn(
              "size-2.5 rounded-full border border-foreground/40 transition-all",
              i === index ? "h-6 bg-foreground" : "bg-foreground/15 hover:bg-foreground/40"
            )}
          />
        ))}
      </nav>
    </div>
  )
}
