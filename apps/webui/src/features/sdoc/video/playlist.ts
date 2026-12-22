/**
 * 视频视图的纯逻辑（AAF-148）：系列邻近文档、跨文档播放队列、分页位置与界面偏好的校验。
 * 后端 sdocDocVideos 的顺序为「最新成片（主视频）→ 内容视频单元 → 其余旧成片」：旧成片只在列表中显示、可手动点播，
 * 连播与滑动切换不播放。系列中没有 current 项时（本文档在垃圾箱或排得太后），视为本文档不在系列中。
 *
 * @example
 * const { prev, next } = neighborDocs(series, 1, 2)
 * const queue = buildQueue([{ docUid, docTitle, videos }, ...])
 * const nextIndex = adjacentPlayable(queue, queueIndexOf(queue, docUid, key), 1)
 *
 * @author AaronZZH & Kiro
 */

import type {
  SdocDocSeries,
  SdocDocSeriesItem,
  SdocDocVideo,
  SdocVideoPage
} from "../runtime/resolvers"

/** 视频在本文档中的稳定键：来源 + 单元 ID、文件 ID 或地址 */
export function videoKeyOf(video: SdocDocVideo): string {
  return `${video.source}:${video.unitId ?? video.fileId ?? video.url}`
}

/** 是否为旧成片：导出成片中不是第一条（最新）的 */
export function isOlderExport(videos: readonly SdocDocVideo[], video: SdocDocVideo): boolean {
  if (video.source !== "export") return false
  const latest = videos.find((item) => item.source === "export")
  return latest !== undefined && videoKeyOf(latest) !== videoKeyOf(video)
}

/** 系列中本文档的位置；没有 current 项时为 -1（视为不在系列中） */
export function currentIndexOf(series: SdocDocSeries | null | undefined): number {
  return series ? series.items.findIndex((item) => item.current) : -1
}

/** 系列中本文档前后最近的有视频的文档（没有视频的跳过）：前 before 份、后 after 份，各按包含顺序；本文档不在系列中时都为空 */
export function neighborDocs(
  series: SdocDocSeries | null | undefined,
  before = 1,
  after = 2
): { prev: SdocDocSeriesItem[]; next: SdocDocSeriesItem[] } {
  const index = currentIndexOf(series)
  if (!series || index < 0) return { prev: [], next: [] }
  const prev = series.items.slice(0, index).filter((item) => item.hasVideo)
  const next = series.items.slice(index + 1).filter((item) => item.hasVideo)
  return { prev: before > 0 ? prev.slice(-before) : [], next: next.slice(0, after) }
}

/** 播放到 timeMs 时所在的页序；还没到第一页起点或没有页时为 -1 */
export function chapterIndexAt(
  pages: readonly SdocVideoPage[] | undefined,
  timeMs: number
): number {
  let found = -1
  let foundStart = Number.NEGATIVE_INFINITY
  for (const page of pages ?? []) {
    if (page.startMs <= timeMs && page.startMs >= foundStart) {
      found = page.index
      foundStart = page.startMs
    }
  }
  return found
}

/** 播放队列中的一项：所属文档与视频；older 为旧成片（只可手动点播，连播与切换跳过） */
export interface QueueItem {
  /** 跨文档唯一：文档 uid + 视频键 */
  key: string
  docUid: string
  docTitle: string
  video: SdocDocVideo
  older: boolean
}

/** 按文档顺序把各文档的视频接成一条队列（含旧成片并标记，供视频列表显示） */
export function buildQueue(
  groups: readonly { docUid: string; docTitle: string; videos: readonly SdocDocVideo[] }[]
): QueueItem[] {
  return groups.flatMap((group) =>
    group.videos.map((video) => ({
      key: `${group.docUid}/${videoKeyOf(video)}`,
      docUid: group.docUid,
      docTitle: group.docTitle,
      video,
      older: isOlderExport(group.videos, video)
    }))
  )
}

/** 某文档的某视频在队列中的位置；找不到为 -1 */
export function queueIndexOf(queue: readonly QueueItem[], docUid: string, key: string): number {
  return queue.findIndex((item) => item.docUid === docUid && videoKeyOf(item.video) === key)
}

/** 从 index 起向前（delta 为 -1）或向后（1）找下一个可播放（非旧成片）的位置；到头或 index 无效为 -1 */
export function adjacentPlayable(
  queue: readonly QueueItem[],
  index: number,
  delta: -1 | 1
): number {
  if (index < 0 || index >= queue.length) return -1
  for (let i = index + delta; i >= 0 && i < queue.length; i += delta) {
    if (!queue[i]?.older) return i
  }
  return -1
}

/** 分页位置（视频中每页的起点）按起点排序，重复页序保留先出现的；没有页时为空 */
export function sortedPages(pages: readonly SdocVideoPage[] | undefined): SdocVideoPage[] {
  const seen = new Set<number>()
  return [...(pages ?? [])]
    .filter((page) => Number.isFinite(page.startMs) && page.startMs >= 0)
    .sort((a, b) => a.startMs - b.startMs)
    .filter((page) => !seen.has(page.index) && seen.add(page.index))
}

/** 分页位置条中的一段：一页占 [startMs, endMs]；leftPercent / widthPercent 为在整条上的位置与宽度（0～100） */
export interface PageSegment {
  index: number
  startMs: number
  endMs: number
  leftPercent: number
  widthPercent: number
  /** 页码（1 起） */
  number: number
  /** 大纲标题（本页有时），否则为空 */
  title?: string
  /** 块内显示的文字：有大纲标题为标题，否则为页码 */
  label: string
  /** 相邻页交替的色调 0 / 1 */
  toneIndex: 0 | 1
}

/** 大纲页目标（goal）→ 页序到标题的映射；空白目标不收 */
export function outlineTitles(
  pages: readonly { index: number; goal: string }[] | undefined
): Map<number, string> {
  const titles = new Map<number, string>()
  for (const page of pages ?? []) {
    const goal = page.goal.trim()
    if (goal) titles.set(page.index, goal)
  }
  return titles
}

/**
 * 分页位置段：每页一块，跨 [本页起点, 下一页起点]，最后一页到视频时长；含起点为 0 的第一页。
 * 时长未知（或不晚于最后一页起点）时最后一页取前一段的长度（只有一页时取 1 秒），整条以最后一页的终点为 100%。
 * 标题只在 titles 给出时使用；截断由显示层负责。
 */
export function pageSegments(
  pages: readonly SdocVideoPage[] | undefined,
  durationMs: number | undefined,
  titles?: ReadonlyMap<number, string>
): PageSegment[] {
  const sorted = sortedPages(pages)
  const last = sorted[sorted.length - 1]
  if (!last) return []
  const previous = sorted[sorted.length - 2]
  const fallbackLength = previous ? last.startMs - previous.startMs : 1000
  const lastEnd =
    durationMs !== undefined && Number.isFinite(durationMs) && durationMs > last.startMs
      ? durationMs
      : last.startMs + Math.max(fallbackLength, 1)
  return sorted.map((page, i) => {
    const endMs = sorted[i + 1]?.startMs ?? lastEnd
    const title = titles?.get(page.index)
    return {
      index: page.index,
      startMs: page.startMs,
      endMs,
      leftPercent: (page.startMs / lastEnd) * 100,
      widthPercent: ((endMs - page.startMs) / lastEnd) * 100,
      number: page.index + 1,
      title,
      label: title ?? String(page.index + 1),
      toneIndex: (i % 2) as 0 | 1
    }
  })
}

/** 滚轮或滑动的位移换成一步：向上（正）为下一条 1、向下为上一条 -1，不足阈值为 0 */
export function stepOf(delta: number, threshold: number): -1 | 0 | 1 {
  if (delta >= threshold) return 1
  if (delta <= -threshold) return -1
  return 0
}

/** 视频的播放来源：平台文件（要鉴权取 blob）或可直接播放的地址；都没有时为 null */
export type VideoSource = { kind: "file"; id: string } | { kind: "url"; url: string }

/** 平台文件的受控地址（/system/files/{id}/content，可带 /api 前缀与查询串） */
const PLATFORM_FILE_URL = /\/system\/files\/([^/?#]+)\/content(?:[?#]|$)/

export function videoSourceOf(video: SdocDocVideo): VideoSource | null {
  if (video.fileId) return { kind: "file", id: video.fileId }
  if (!video.url) return null
  const match = PLATFORM_FILE_URL.exec(video.url)
  if (match?.[1]) return { kind: "file", id: decodeURIComponent(match[1]) }
  return { kind: "url", url: video.url }
}

/** 毫秒 → m:ss（满一小时为 h:mm:ss） */
export function formatClock(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return "--:--"
  const total = Math.floor(ms / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, "0")
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`
}

// ─── 界面偏好（存本地，不写文档） ───

/** 可选倍速 */
export const VIDEO_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const

export interface VideoSettings {
  /** 连播：播完接下一个，本文档播完切到系列中的下一份 */
  autoplay: boolean
  rate: number
  /** 显示分页位置：播放器进度条上方的分页刻度与视频列表中的页号 */
  showPages: boolean
}

export const DEFAULT_VIDEO_SETTINGS: VideoSettings = { autoplay: true, rate: 1, showPages: false }

/** 本地存的偏好可能被改坏或来自旧版：逐项校验，不合法的用默认值 */
export function normalizeVideoSettings(raw: unknown): VideoSettings {
  const value = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {}
  return {
    autoplay:
      typeof value.autoplay === "boolean" ? value.autoplay : DEFAULT_VIDEO_SETTINGS.autoplay,
    rate:
      typeof value.rate === "number" && VIDEO_RATES.some((rate) => rate === value.rate)
        ? value.rate
        : DEFAULT_VIDEO_SETTINGS.rate,
    showPages:
      typeof value.showPages === "boolean" ? value.showPages : DEFAULT_VIDEO_SETTINGS.showPages
  }
}
