/**
 * 分页视图的时间线（见 docs/design/sdoc/presentation.md「分页视图」）：各页按时长首尾相接，
 * 任一全片时刻都能直接定位到页、页内时间与当前句，不依赖之前播过什么。
 * 页时长：narration 取 max(整页音频时长, 最后一句结束 + 尾部停顿)，尾部停顿即最后一句的 pauseMs（缺省 500 ms，AAF-145 12-20 确认），
 * 没有讲稿 5000 ms；manual 取设定值。转场占进入页开头，不加长全片。
 * 讲稿未配音时句子时间按字数估算：每秒 4 字、每句至少 1.5 秒。
 *
 * @example
 * const timeline = compilePaged(view, content)
 * const { index, local, cue } = locatePaged(timeline, 12_300)
 *
 * @author AaronZZH & Kiro
 */

import {
  type CaptionCue,
  type ContentLayer,
  headingDataSchema,
  type NarrationData,
  narrationDataSchema,
  unitData
} from "../model/content.schema"
import type { Page, PagedView } from "../model/paged-view.schema"

/** 尾部停顿的缺省值：最后一句没有 pauseMs 时 */
export const DEFAULT_TAIL_PAUSE_MS = 500
export const SILENT_PAGE_MS = 5000
const CHARS_PER_SECOND = 4
const MIN_CUE_MS = 1500
const SENTENCE_END = /(?<=[。！？!?；;])|\n+/

export interface CompiledPage {
  index: number
  id: string
  startMs: number
  durationMs: number
  cues: CaptionCue[]
  /** 本页配音单元 */
  narration?: string
}

export interface PagedTimeline {
  pages: CompiledPage[]
  durationMs: number
}

/** 按句号、问号、叹号、分号与换行分句，去掉空句 */
export function splitSentences(transcript: string): string[] {
  return transcript
    .split(SENTENCE_END)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

/** 按字数估算句子时间；idPrefix 保证句子 id 全文档唯一 */
export function estimateCues(transcript: string, idPrefix: string): CaptionCue[] {
  let offset = 0
  return splitSentences(transcript).map((text, i) => {
    const duration = Math.max(MIN_CUE_MS, Math.round((text.length / CHARS_PER_SECOND) * 1000))
    const cue = { id: `${idPrefix}-c${i + 1}`, text, startMs: offset, endMs: offset + duration }
    offset += duration
    return cue
  })
}

/** 尾部停顿：最后一句的 pauseMs，缺省 500 ms；没有句子时为 0 */
export function tailPauseOf(cues: readonly CaptionCue[]): number {
  const last = cues.at(-1)
  return last ? (last.pauseMs ?? DEFAULT_TAIL_PAUSE_MS) : 0
}

/** 整页音频时长（音频素材提示中的时长）；没有时为 0 */
export function pageAudioMs(narration: Pick<NarrationData, "audio"> | null): number {
  return narration?.audio?.hint.durationMs ?? 0
}

export function compilePaged(view: PagedView, content: ContentLayer): PagedTimeline {
  let start = 0
  const pages = view.pages.map((page, index) => {
    const narration = unitData(content, page.narration, narrationDataSchema)
    const cues = narration?.cues ?? []
    const last = cues.at(-1)
    const durationMs =
      page.duration.mode === "manual"
        ? page.duration.ms
        : last
          ? Math.max(pageAudioMs(narration), last.endMs + tailPauseOf(cues))
          : SILENT_PAGE_MS
    const compiled = {
      index,
      id: page.id,
      startMs: start,
      durationMs,
      cues,
      narration: page.narration
    }
    start += durationMs
    return compiled
  })
  return { pages, durationMs: start }
}

/** 页的标题：第一个绑定标题单元的文字节点（播放器多页预览与时间线页轨共用） */
export function pageTitleOf(page: Page, content: ContentLayer): string | undefined {
  for (const layer of page.layers)
    for (const node of layer.nodes) {
      if (node.widget !== "text") continue
      const heading = unitData(content, node.bind, headingDataSchema)
      if (heading) return heading.text
    }
  return undefined
}

/** 全片时刻 → 所在页、页内时间与当前句；超出范围时取两端 */
export function locatePaged(timeline: PagedTimeline, t: number) {
  const clamped = Math.min(Math.max(t, 0), Math.max(timeline.durationMs - 1, 0))
  const found = timeline.pages.findIndex((page) => clamped < page.startMs + page.durationMs)
  const index = found < 0 ? timeline.pages.length - 1 : found
  const page = timeline.pages[index]
  const local = page ? clamped - page.startMs : 0
  const cue = page?.cues.find((item) => local >= item.startMs && local < item.endMs)
  return { index, page, local, cue }
}

/** 句中的一个字词：时间相对本页开始 */
export interface CueWord {
  text: string
  startMs: number
  endMs: number
}

/** 中文等一字一词；字母数字连写为一词；空白与标点跟在前一个词后面 */
const WORD_TOKEN = /[A-Za-z0-9'’.-]+\s*|[^\sA-Za-z0-9][\s，。、！？；：,.!?;:）)」』”]*/gu

/** 把一句拆成字词，句内时间按字数均分（TTS 不返回逐字时间，字级为近似） */
export function cueWords(cue: CaptionCue): CueWord[] {
  const parts = cue.text.match(WORD_TOKEN) ?? []
  const total = parts.reduce((sum, part) => sum + part.trim().length, 0) || 1
  const span = cue.endMs - cue.startMs
  let t = cue.startMs
  return parts.map((text) => {
    const endMs = t + (text.trim().length / total) * span
    const word = { text, startMs: t, endMs }
    t = endMs
    return word
  })
}
