/**
 * 座舱入口：首次进入时全屏播放入口视频，视频播完或 5 秒后（先到为准）自动淡出进入座舱，
 * 随时可跳过；看过之后直接进入座舱。视频加载失败或被浏览器拦截自动播放时，同样 5 秒后进入。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { AnimatePresence, motion } from "framer-motion"
import { useEffect } from "react"
import { Button } from "@/components/ui/button"
import { sdocMedia } from "@/features/sdoc/media"
import { useCockpitStore } from "../../features/sdoc/shell/store"

/** 最长停留时长（毫秒），到时自动进入 */
const MAX_ENTRY_MS = 5000

const ENTRY_VIDEO = sdocMedia("/video/bg-2.mp4")
const ENTRY_POSTER = sdocMedia("/video/poster-1.jpg")

export function CockpitEntryGate() {
  const entrySeen = useCockpitStore((s) => s.entrySeen)
  const markEntrySeen = useCockpitStore((s) => s.markEntrySeen)

  useEffect(() => {
    if (entrySeen) return
    const timer = window.setTimeout(markEntrySeen, MAX_ENTRY_MS)
    return () => window.clearTimeout(timer)
  }, [entrySeen, markEntrySeen])

  return (
    <AnimatePresence>
      {!entrySeen && (
        <motion.div
          key="entry"
          className="fixed inset-0 z-50 overflow-hidden bg-[#0f1b3d]"
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6 }}
        >
          <video
            className="absolute inset-0 h-full w-full object-cover"
            autoPlay
            muted
            playsInline
            poster={ENTRY_POSTER}
            onEnded={markEntrySeen}
            aria-hidden="true"
            tabIndex={-1}
          >
            <source src={ENTRY_VIDEO} type="video/mp4" />
          </video>

          <Button
            variant="ghost"
            size="sm"
            className="absolute top-4 right-4 z-10 bg-black/20 text-white/80 backdrop-blur hover:bg-black/40 hover:text-white"
            onClick={markEntrySeen}
          >
            跳过
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
