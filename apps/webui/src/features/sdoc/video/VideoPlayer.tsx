/**
 * 视频播放器（AAF-148）：原生 <video>（自带控制条），倍速取自界面偏好，在原生菜单里改倍速时回写偏好。
 * 「显示分页位置」开启且导出成片有每页起点时，在视频正下方（原生控制条之下）排一条与视频同宽的分页位置条：每页一块（仅交替色调，有大纲标题时标题、否则页码），点块跳到该页，条上盖一层随播放进度推进的半透明高亮。
 * 地址经 useVideoSrc 解析（平台文件鉴权取 blob）；src 变化且 autoPlay 时自动开始播放（浏览器拦截时停在开头）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { type RefObject, useEffect, useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type { SdocDocVideo } from "../runtime/resolvers"
import { PageSegments } from "./PageSegments"
import { chapterIndexAt, VIDEO_RATES } from "./playlist"
import { useVideoSrc } from "./use-video-src"
import { useVideoSettingsStore } from "./video-settings-store"

/** 原生控制条的高度（像素，各浏览器约 40～48）：视频列表浮层盖在其上方；手势（滚轮、滑动）不在此区域内触发 */
export const NATIVE_CONTROLS_PX = 48
/** 分页位置条的高度（像素）：排在视频正下方，视频区域相应缩小 */
export const PAGE_STRIP_PX = 16

interface VideoPlayerProps {
  video: SdocDocVideo
  videoRef: RefObject<HTMLVideoElement | null>
  autoPlay: boolean
  onEnded: () => void
  /** 显示分页位置条（界面偏好「显示分页位置」） */
  showPages: boolean
  /** 页序 → 大纲标题（仅焦点文档的最新成片传入，其余只显示页码） */
  titles?: ReadonlyMap<number, string>
  className?: string
}

export function VideoPlayer({
  video,
  videoRef,
  autoPlay,
  onEnded,
  showPages,
  titles,
  className
}: VideoPlayerProps) {
  const { data: src, isPending, isError } = useVideoSrc(video)
  const rate = useVideoSettingsStore((s) => s.rate)
  const setRate = useVideoSettingsStore((s) => s.setRate)
  const [durationMs, setDurationMs] = useState<number | undefined>(video.durationMs)
  // 当前所在页序（只用于提示与 aria-current）：仅页序变化时才重渲染
  const [currentPage, setCurrentPage] = useState(-1)

  // 倍速：换地址后浏览器会把 playbackRate 重置为 defaultPlaybackRate，两者都设
  // biome-ignore lint/correctness/useExhaustiveDependencies: src 变化需重新应用倍速
  useEffect(() => {
    const element = videoRef.current
    if (!element) return
    element.defaultPlaybackRate = rate
    element.playbackRate = rate
  }, [rate, videoRef, src])

  useEffect(() => {
    const element = videoRef.current
    if (!element || !src || !autoPlay) return
    void element.play().catch(() => {
      // 浏览器拦截自动播放（未与页面交互）时停在开头，由用户点播放
    })
  }, [src, autoPlay, videoRef])

  const showStrip = showPages && (video.pages?.length ?? 0) > 0

  const seek = (startMs: number) => {
    const element = videoRef.current
    if (!element) return
    element.currentTime = startMs / 1000
    void element.play().catch(() => {})
  }

  return (
    <div className={cn("flex min-h-0 flex-col bg-black", className)}>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        {isPending ? (
          <Skeleton className="size-full rounded-none" />
        ) : isError || !src ? (
          <p className="p-4 text-sm text-white/70">视频地址取不到，稍后刷新重试</p>
        ) : (
          // biome-ignore lint/a11y/useMediaCaption: 字幕已烧录进成片或由内容单元自带，暂无单独字幕轨
          <video
            ref={videoRef}
            src={src}
            controls
            playsInline
            preload="auto"
            className="size-full object-contain"
            onLoadedMetadata={(event) => {
              const seconds = event.currentTarget.duration
              if (Number.isFinite(seconds)) setDurationMs(seconds * 1000)
              event.currentTarget.defaultPlaybackRate = rate
              event.currentTarget.playbackRate = rate
            }}
            onTimeUpdate={(event) =>
              setCurrentPage(chapterIndexAt(video.pages, event.currentTarget.currentTime * 1000))
            }
            onRateChange={(event) => {
              const next = event.currentTarget.playbackRate
              if (next !== rate && VIDEO_RATES.some((item) => item === next)) setRate(next)
            }}
            onEnded={onEnded}
          />
        )}
      </div>
      {src && showStrip && (
        <PageSegments
          videoRef={videoRef}
          pages={video.pages}
          durationMs={durationMs}
          titles={titles}
          currentPage={currentPage}
          onSeek={seek}
          label="分页位置"
          height={PAGE_STRIP_PX}
          className="shrink-0 bg-background py-0.5"
        />
      )}
    </div>
  )
}
