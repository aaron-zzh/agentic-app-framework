/**
 * 演示的时间线适配器（AAF-145 #14504，见 docs/task/v0.13/AAF-145/ui-design.md「轨道」「拖动与裁剪」）：
 * - tracks：演示 → 页、讲稿与字幕、配音、数字人（开启 avatarEnabled 时）四条轨道，带忙碌、失败、角标与裁剪手柄；
 * - apply：时间修改 → 新的内容层或视图层（只改时间数据，不提交任务，12-20 确认）：
 *   - set-pause（非末句）：改本句 pauseMs，本页其后的句子整体平移；已配音的页置 audioStale（整页音频与新时间不再对齐）；
 *   - set-pause（末句）/ resize-tail（有讲稿）：改末句 pauseMs 即尾部停顿，不置 audioStale（页尾停顿不在整页音频里，12-20 补充决定 A）；
 *   - resize-tail（没有讲稿或固定时长的页）：改视图层页时长 duration = manual；
 * - inspect：属性区的字段值、范围与当前指令（撤销栈记旧值用）；
 * - staleAudioPages：「配音待更新」的页（更新配音与数字人的范围）。
 * 纯逻辑，不读写缓存；写入由 editing/use-cut-edits.ts 经文档写入完成。
 *
 * @example
 * const data = presentationTracks({ docUid, content, view, timeline, jobs, avatarEnabled, editable: true })
 * const change = applyTimelineEdit(content, view, { kind: "set-pause", page: 0, cueId: "n1-c1", valueMs: 800 })
 *
 * @author AaronZZH & Kiro
 */

import type { ApprovalState } from "../review/review-rows"
import type { SdocJob } from "../runtime/resolvers"
import {
  type CaptionCue,
  type ContentLayer,
  type NarrationData,
  narrationDataSchema,
  unitData
} from "../sense-ui/core/model/content.schema"
import type { PagedView } from "../sense-ui/core/model/paged-view.schema"
import { formatSeconds, formatTick } from "../sense-ui/core/timeline/format"
import type {
  Clip,
  ClipBadge,
  ClipHandle,
  TimelineData,
  TimelineEdit,
  TimelineSelection,
  Track,
  TrackWaveform
} from "../sense-ui/core/timeline/model"
import {
  type CompiledPage,
  cueWords,
  type PagedTimeline,
  pageTitleOf,
  tailPauseOf
} from "../sense-ui/core/timeline/paged-timeline"
import type { Peaks } from "../sense-ui/core/timeline/peaks"
import { latestStepJobs } from "./PageSteps"
import { MS_PER_CHAR } from "./review"

/** 句后停顿范围 */
export const PAUSE_RANGE = { minMs: 0, maxMs: 5000 } as const
/** 尾部停顿范围 */
export const TAIL_RANGE = { minMs: 0, maxMs: 10_000 } as const
/** 没有讲稿的页的固定时长范围 */
export const FIXED_DURATION_RANGE = { minMs: 1000, maxMs: 600_000 } as const

/** 轨道 id */
export const TRACK_IDS = {
  page: "page",
  transcript: "transcript",
  audio: "audio",
  avatar: "avatar"
} as const

/** 各轨道高度（像素）；剪辑时底栏高度按可见轨道求和（editing/cut-panel-height.ts） */
export const TRACK_HEIGHTS = {
  page: 40,
  transcript: 32,
  audio: 28,
  avatar: 24
} as const

export interface PresentationTracksInput {
  docUid: string
  content: ContentLayer
  view: PagedView
  timeline: PagedTimeline
  jobs: readonly SdocJob[]
  avatarEnabled: boolean
  /** 编辑模式：显示裁剪手柄 */
  editable: boolean
  /** 页序 → 审核状态（页轨角标）；缺省不显示 */
  approvals?: ReadonlyMap<number, ApprovalState>
  /** 页序 → 整页配音的波形峰值；没有时配音轨画按句的简易条 */
  waveforms?: ReadonlyMap<number, Peaks>
}

function isRunning(job: SdocJob | undefined): boolean {
  return job?.status === "PENDING" || job?.status === "RUNNING"
}

function failure(job: SdocJob | undefined): string | undefined {
  return job?.status === "FAILED" ? (job.failureMessage ?? "任务失败") : undefined
}

function seconds(ms: number): string {
  return `${formatSeconds(ms)} 秒`
}

/** 非空白字符数（按码点） */
function charCount(text: string): number {
  let count = 0
  for (const ch of text) if (!/\s/u.test(ch)) count++
  return count
}

/** 本页的时长是否由讲稿决定（有句子且不是固定时长）：是则页尾手柄改尾部停顿，否则改页时长 */
export function pageTimedByTranscript(view: PagedView, page: CompiledPage): boolean {
  return page.cues.length > 0 && view.pages[page.index]?.duration.mode !== "manual"
}

/** 句 i 之后的停顿：非末句为到下一句开始的间隔，末句为尾部停顿 */
export function cuePause(cues: readonly CaptionCue[], index: number): number {
  const cue = cues[index]
  if (!cue) return 0
  const next = cues[index + 1]
  if (!next) return tailPauseOf(cues)
  return Math.max(0, next.startMs - cue.endMs)
}

const APPROVAL_BADGES: Partial<Record<ApprovalState, ClipBadge>> = {
  approved: { icon: "check", tone: "success", label: "已通过" },
  stale: { icon: "rotate", tone: "warning", label: "已改稿，待重新通过" }
}

const APPROVAL_TEXT: Record<ApprovalState, string> = {
  approved: "已通过",
  pending: "待审核",
  stale: "已改稿，待重新通过",
  none: "无讲稿"
}

const STALE_AUDIO_BADGE: ClipBadge = { icon: "dot", tone: "warning", label: "配音待更新" }

/** 演示 → 轨道 */
export function presentationTracks(input: PresentationTracksInput): TimelineData {
  const { docUid, content, view, timeline, jobs, avatarEnabled, editable } = input
  const pageClips: Clip[] = []
  const cueClips: Clip[] = []
  const audioClips: Clip[] = []
  const avatarClips: Clip[] = []
  const waveforms: TrackWaveform[] = []

  for (const page of timeline.pages) {
    const sourcePage = view.pages[page.index]
    const narration = unitData(content, page.narration, narrationDataSchema)
    const stepJobs = latestStepJobs(jobs, docUid, page.index)
    const transcriptBusy = isRunning(stepJobs.TRANSCRIPT)
    const narrationBusy = isRunning(stepJobs.NARRATION)
    const avatarBusy = isRunning(stepJobs.AVATAR)
    const pageNo = page.index + 1
    const pageEnd = page.startMs + page.durationMs
    const target: TimelineSelection = { kind: "page", index: page.index }
    const approval = input.approvals?.get(page.index)

    // 页轨
    const badges: ClipBadge[] = []
    const approvalBadge = approval ? APPROVAL_BADGES[approval] : undefined
    if (approvalBadge) badges.push(approvalBadge)
    if (narration?.transcriptMeta?.source === "manual") {
      badges.push({ icon: "pen", tone: "muted", label: "手动讲稿" })
    }
    if (narration?.audioStale) badges.push(STALE_AUDIO_BADGE)
    const byTranscript = pageTimedByTranscript(view, page)
    const lastCue = page.cues.at(-1)
    const handleAllowed = editable && !transcriptBusy && !narrationBusy
    const pageHandle: ClipHandle | undefined = !handleAllowed
      ? undefined
      : byTranscript && lastCue
        ? {
            edit: { kind: "resize-tail", page: page.index, valueMs: tailPauseOf(page.cues) },
            anchorMs: page.startMs + lastCue.endMs,
            ...TAIL_RANGE,
            gridOriginMs: page.startMs,
            valueKind: "tail-pause",
            ariaLabel: `第 ${pageNo} 页尾部停顿`
          }
        : {
            edit: { kind: "resize-tail", page: page.index, valueMs: page.durationMs },
            anchorMs: page.startMs,
            ...FIXED_DURATION_RANGE,
            gridOriginMs: page.startMs,
            valueKind: "duration",
            ariaLabel: `第 ${pageNo} 页时长`
          }
    pageClips.push({
      id: `page-${page.id}`,
      startMs: page.startMs,
      endMs: pageEnd,
      page: page.index,
      target,
      index: String(pageNo),
      label: sourcePage ? pageTitleOf(sourcePage, content) : undefined,
      meta: formatTick(page.durationMs, 1000),
      ariaLabel: [
        `第 ${pageNo} 页`,
        `${Math.round(page.durationMs / 1000)} 秒`,
        approval ? APPROVAL_TEXT[approval] : null,
        narration?.audioStale ? "配音待更新" : null
      ]
        .filter(Boolean)
        .join("，"),
      tone: "solid",
      badges,
      handle: pageHandle
    })

    // 讲稿与字幕轨
    const transcriptError = failure(stepJobs.TRANSCRIPT)
    if (page.cues.length === 0) {
      cueClips.push({
        id: `cue-empty-${page.id}`,
        startMs: page.startMs,
        endMs: pageEnd,
        page: page.index,
        target,
        label: "无讲稿",
        ariaLabel: `第 ${pageNo} 页，无讲稿`,
        tone: "placeholder",
        busy: transcriptBusy,
        error: transcriptError
      })
    }
    const voiced = narration?.timing === "audio"
    const peaks = input.waveforms?.get(page.index)
    if (voiced && peaks) {
      waveforms.push({
        id: `wave-${page.id}`,
        startMs: page.startMs,
        endMs: page.startMs + peaks.durationMs,
        peaks
      })
    }
    page.cues.forEach((cue, i) => {
      const cueTarget: TimelineSelection = { kind: "cue", page: page.index, cueId: cue.id }
      const startMs = page.startMs + cue.startMs
      const endMs = page.startMs + cue.endMs
      const pause = cuePause(page.cues, i)
      const isLast = i === page.cues.length - 1
      const words = cue.words
      const marks =
        words && words.length > 0
          ? { atMs: words.slice(1).map((w) => page.startMs + w.startMs), approximate: false }
          : {
              atMs: cueWords(cue)
                .slice(1)
                .map((w) => page.startMs + w.startMs),
              approximate: true
            }
      const cueLabel = `第 ${pageNo} 页第 ${i + 1} 句`
      cueClips.push({
        id: `cue-${cue.id}`,
        startMs,
        endMs,
        page: page.index,
        target: cueTarget,
        label: cue.text,
        ariaLabel: `${cueLabel}：${cue.text}，${seconds(cue.endMs - cue.startMs)}，${isLast ? "尾部" : ""}停顿 ${seconds(pause)}`,
        tone: "solid",
        marks,
        busy: transcriptBusy,
        error: i === 0 ? transcriptError : undefined,
        handle:
          handleAllowed && !isLast
            ? {
                edit: { kind: "set-pause", page: page.index, cueId: cue.id, valueMs: pause },
                anchorMs: endMs,
                ...PAUSE_RANGE,
                gridOriginMs: 0,
                valueKind: "pause",
                ariaLabel: `${cueLabel}之后的停顿`
              }
            : undefined
      })

      // 配音轨：已配音为实心条（有波形时只画边框），未配音为虚线「估算」
      const audioMs = cue.audio?.durationMs ?? cue.endMs - cue.startMs
      const level =
        voiced && audioMs > 0
          ? Math.min(1, Math.max(0.25, (charCount(cue.text) * MS_PER_CHAR) / audioMs))
          : undefined
      audioClips.push({
        id: `audio-${cue.id}`,
        startMs,
        endMs,
        page: page.index,
        target: cueTarget,
        label: voiced ? undefined : "估算",
        ariaLabel: `${cueLabel}配音，${voiced ? seconds(audioMs) : "估算"}`,
        tone: voiced ? (peaks ? "outline" : "solid") : "estimated",
        level,
        badges: i === 0 && narration?.audioStale ? [STALE_AUDIO_BADGE] : undefined,
        busy: narrationBusy,
        error: i === 0 ? failure(stepJobs.NARRATION) : undefined
      })
    })

    // 数字人轨（只读）
    if (avatarEnabled) {
      const avatar = narration?.avatar
      const avatarError = failure(stepJobs.AVATAR)
      const segments = avatar?.segments ?? []
      segments.forEach((segment, i) => {
        avatarClips.push({
          id: `avatar-${page.id}-${i}`,
          startMs: page.startMs + segment.startMs,
          endMs: page.startMs + segment.endMs,
          page: page.index,
          target,
          label: avatar?.stale ? "已过期" : undefined,
          ariaLabel: `第 ${pageNo} 页数字人第 ${i + 1} 段，${avatar?.stale ? "已过期" : "已生成"}`,
          tone: avatar?.stale ? "stale" : "solid",
          busy: avatarBusy,
          error: i === 0 ? avatarError : undefined
        })
      })
      // 没有片段但有任务状态时，用整页范围的空白占位显示忙碌与失败
      if (segments.length === 0 && (avatarBusy || avatarError)) {
        avatarClips.push({
          id: `avatar-empty-${page.id}`,
          startMs: page.startMs,
          endMs: pageEnd,
          page: page.index,
          target,
          ariaLabel: `第 ${pageNo} 页数字人，${avatarBusy ? "生成中" : "生成失败"}`,
          tone: "placeholder",
          busy: avatarBusy,
          error: avatarError
        })
      }
    }
  }

  const trackOf = (
    id: string,
    label: string,
    icon: Track["icon"],
    heightPx: number,
    clips: Clip[]
  ): Track => ({
    id,
    label,
    icon,
    heightPx,
    clips,
    busy: clips.some((clip) => clip.busy),
    error: clips.some((clip) => clip.error !== undefined)
  })
  const tracks: Track[] = [
    {
      ...trackOf(TRACK_IDS.page, "页", "page", TRACK_HEIGHTS.page, pageClips),
      highlightPlaying: true
    },
    trackOf(TRACK_IDS.transcript, "讲稿", "transcript", TRACK_HEIGHTS.transcript, cueClips),
    { ...trackOf(TRACK_IDS.audio, "配音", "audio", TRACK_HEIGHTS.audio, audioClips), waveforms },
    ...(avatarEnabled
      ? [trackOf(TRACK_IDS.avatar, "数字人", "avatar", TRACK_HEIGHTS.avatar, avatarClips)]
      : [])
  ]
  return {
    tracks,
    durationMs: timeline.durationMs,
    pageStarts: timeline.pages.slice(1).map((page) => page.startMs)
  }
}

/** 时间修改的写入结果：只给出变化的层 */
export interface TimelineChange {
  content?: ContentLayer
  view?: PagedView
}

function clampValue(value: number, range: { minMs: number; maxMs: number }): number {
  return Math.round(Math.min(Math.max(value, range.minMs), range.maxMs))
}

function withNarration(content: ContentLayer, id: string, data: NarrationData): ContentLayer {
  const unit = content.units[id]
  if (!unit) return content
  return { ...content, units: { ...content.units, [id]: { ...unit, data } } }
}

/** 本句（及其后）平移 delta 毫秒：句子与字级时间一起移 */
function shiftCue(cue: CaptionCue, delta: number): CaptionCue {
  return {
    ...cue,
    startMs: cue.startMs + delta,
    endMs: cue.endMs + delta,
    words: cue.words?.map((word) => ({
      ...word,
      startMs: word.startMs + delta,
      endMs: word.endMs + delta
    }))
  }
}

/** 时间修改 → 新的内容层或视图层；指令对不上文档（页、句不存在）时为 null */
export function applyTimelineEdit(
  content: ContentLayer,
  view: PagedView,
  edit: TimelineEdit
): TimelineChange | null {
  const page = view.pages[edit.page]
  if (!page) return null
  const narrationId = page.narration
  const narration = unitData(content, narrationId, narrationDataSchema)
  const cues = narration?.cues ?? []
  const timedByTranscript = cues.length > 0 && page.duration.mode !== "manual"

  if (edit.kind === "resize-tail" && !timedByTranscript) {
    const ms = clampValue(edit.valueMs, FIXED_DURATION_RANGE)
    const pages = view.pages.map((item, i) =>
      i === edit.page ? { ...item, duration: { mode: "manual" as const, ms } } : item
    )
    return { view: { ...view, pages } }
  }
  if (!narration || !narrationId || cues.length === 0) return null

  const lastIndex = cues.length - 1
  const cueId = edit.kind === "set-pause" ? edit.cueId : null
  const index = cueId === null ? lastIndex : cues.findIndex((c) => c.id === cueId)
  if (index < 0) return null

  if (index === lastIndex) {
    // 尾部停顿：只改末句 pauseMs；页尾停顿不在整页音频里，不置 audioStale（12-20 补充决定 A）
    const pauseMs = clampValue(edit.valueMs, TAIL_RANGE)
    const next = cues.map((cue, i) => (i === lastIndex ? { ...cue, pauseMs } : cue))
    return { content: withNarration(content, narrationId, { ...narration, cues: next }) }
  }

  // 句间停顿：本句 pauseMs 改为新值，其后的句子整体平移；已配音的页整页音频与新时间不再对齐
  const pauseMs = clampValue(edit.valueMs, PAUSE_RANGE)
  const delta = pauseMs - cuePause(cues, index)
  const next = cues.map((cue, i) =>
    i === index ? { ...cue, pauseMs } : i > index ? shiftCue(cue, delta) : cue
  )
  const voiced = narration.timing === "audio" || narration.audio !== undefined
  return {
    content: withNarration(content, narrationId, {
      ...narration,
      cues: next,
      ...(voiced && delta !== 0 ? { audioStale: true } : {})
    })
  }
}

/** 指令在当前文档中的值（撤销栈记旧值用）；对不上文档时为 null */
export function currentEdit(
  content: ContentLayer,
  view: PagedView,
  timeline: PagedTimeline,
  edit: TimelineEdit
): TimelineEdit | null {
  const page = timeline.pages[edit.page]
  if (!page) return null
  if (edit.kind === "resize-tail") {
    return {
      ...edit,
      valueMs: pageTimedByTranscript(view, page) ? tailPauseOf(page.cues) : page.durationMs
    }
  }
  const narration = unitData(content, page.narration, narrationDataSchema)
  const cues = narration?.cues ?? []
  const cueId = edit.cueId
  const index = cues.findIndex((cue) => cue.id === cueId)
  return index < 0 ? null : { ...edit, valueMs: cuePause(cues, index) }
}

/** 属性区「时长」块：本页时长、尾部停顿或固定时长 */
export interface PageTimingInspect {
  durationMs: number
  /** 有讲稿的页：尾部停顿 */
  tail: { valueMs: number; minMs: number; maxMs: number } | null
  /** 没有讲稿的页：固定时长 */
  fixed: { valueMs: number; minMs: number; maxMs: number } | null
}

export function inspectPageTiming(
  view: PagedView,
  timeline: PagedTimeline,
  pageIndex: number
): PageTimingInspect | null {
  const page = timeline.pages[pageIndex]
  if (!page) return null
  const byTranscript = pageTimedByTranscript(view, page)
  return {
    durationMs: page.durationMs,
    tail: byTranscript ? { valueMs: tailPauseOf(page.cues), ...TAIL_RANGE } : null,
    fixed: byTranscript ? null : { valueMs: page.durationMs, ...FIXED_DURATION_RANGE }
  }
}

/** 属性区本句面板 */
export interface CueInspect {
  cue: CaptionCue
  /** 句序（从 0 起） */
  index: number
  isLast: boolean
  /** 本句之后的停顿（末句为尾部停顿） */
  pauseMs: number
  pauseRange: { minMs: number; maxMs: number }
  durationMs: number
  /** 本句已有句子音频（整页已配音） */
  voiced: boolean
  /** 本句所在页的开头（全片时间） */
  pageStartMs: number
}

export function inspectCue(
  content: ContentLayer,
  timeline: PagedTimeline,
  pageIndex: number,
  cueId: string
): CueInspect | null {
  const page = timeline.pages[pageIndex]
  if (!page) return null
  const index = page.cues.findIndex((cue) => cue.id === cueId)
  const cue = page.cues[index]
  if (!cue) return null
  const narration = unitData(content, page.narration, narrationDataSchema)
  const isLast = index === page.cues.length - 1
  return {
    cue,
    index,
    isLast,
    pauseMs: cuePause(page.cues, index),
    pauseRange: isLast ? TAIL_RANGE : PAUSE_RANGE,
    durationMs: cue.endMs - cue.startMs,
    voiced: narration?.timing === "audio" && cue.audio !== undefined,
    pageStartMs: page.startMs
  }
}

/** 「配音待更新」的页序 */
export function staleAudioPages(content: ContentLayer, view: PagedView): number[] {
  return view.pages.flatMap((page, index) =>
    unitData(content, page.narration, narrationDataSchema)?.audioStale ? [index] : []
  )
}

/** 全片摘要：页数、时长、已配音页数 */
export function timelineSummary(content: ContentLayer, timeline: PagedTimeline) {
  return {
    pages: timeline.pages.length,
    durationMs: timeline.durationMs,
    voiced: timeline.pages.filter(
      (page) => unitData(content, page.narration, narrationDataSchema)?.timing === "audio"
    ).length
  }
}
