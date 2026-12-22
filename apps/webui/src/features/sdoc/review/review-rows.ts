/**
 * 审核台的纯逻辑（AAF-144 #14418，见 docs/task/v0.13/AAF-144/ui-design.md「组件拆分」）：
 * - reviewDocOf：焦点文档 → 审核所需的内容层、页序列、课程设定与大纲；所有演示都进审核台（12-20 修订，课程设定可为空）；
 * - buildReviewRows：每页一行（讲稿、审核三态、风险含读时推算的超时、估算 / 目标时长、本页大纲、讲稿任务）；
 * - 筛选、进度（只计有讲稿的页）、可一键通过的页、按钮不可用原因、待生成配音（开启数字人时含数字人）的页；
 * - 大纲编辑：分组、改页、移章、增删章节，每次修改都回到草稿。
 * 判定规则基于 presentation/review.ts，与后端 ReviewState 一致。
 *
 * @author AaronZZH & Kiro
 */

import type { SdocDocSummary } from "../data/fixtures"
import {
  isApproved,
  type PageRisk,
  type PageRiskCode,
  pageRate,
  pageRisks,
  pageTargetSeconds,
  estimateSeconds as readSeconds
} from "../presentation/review"
import type { SdocCourseEstimate, SdocJob, SdocJobKind } from "../runtime/resolvers"
import {
  type AssetRef,
  type ContentLayer,
  type CourseOutline,
  type CourseSettings,
  contentLayerSchema,
  imageDataSchema,
  type NarrationData,
  narrationDataSchema,
  sectionDataSchema,
  unitData
} from "../sense-ui/core/model/content.schema"
import { pagedViewSchema } from "../sense-ui/core/model/paged-view.schema"

/** 风险显示顺序：事实错误在前，超时在后（页卡只取前 3 个） */
export const RISK_ORDER: readonly PageRiskCode[] = [
  "FABRICATION",
  "UNREADABLE",
  "JARGON",
  "ABRUPT",
  "OVERTIME"
]

/** 审核台关心的任务种类（稳定引用，作查询键） */
export const REVIEW_JOB_KINDS: SdocJobKind[] = ["OUTLINE", "TRANSCRIPT", "NARRATION", "AVATAR"]

/** 审核页序列中的一页：页序、页单元（section，AI 解读挂在其下）、配音单元与缩略图素材（整页图背景时） */
export interface ReviewPageRef {
  index: number
  section?: string
  narration?: string
  thumb?: AssetRef
}

/** 审核台读到的演示 */
export interface ReviewDoc {
  uid: string
  content: ContentLayer
  pages: ReviewPageRef[]
  course: CourseSettings
  outline: CourseOutline | null
}

/**
 * 焦点文档 → 审核所需数据；不是合法的分页演示时为 null。没有课程设定时 course 为空对象（12-20 修订：审核台不以课程设定为前提）。
 * 是否为演示类型由调用方判断，这里只看内容层与分页视图。
 */
export function reviewDocOf(
  doc: Pick<SdocDocSummary, "uid" | "content" | "layouts">
): ReviewDoc | null {
  const content = contentLayerSchema.safeParse(doc.content)
  if (!content.success) return null
  const view = pagedViewSchema.safeParse(doc.layouts?.paged)
  if (!view.success) return null
  const root = unitData(content.data, content.data.root, sectionDataSchema)
  const pages = view.data.pages.map((page, index): ReviewPageRef => {
    const background = page.background
    const image =
      background.kind === "image" ? unitData(content.data, background.bind, imageDataSchema) : null
    return { index, section: page.source, narration: page.narration, thumb: image?.asset }
  })
  return {
    uid: doc.uid,
    content: content.data,
    pages,
    course: root?.course ?? {},
    outline: root?.outline ?? null
  }
}

/** 审核三态（无讲稿另计）：已通过、待审核、通过后改稿待重新通过 */
export type ApprovalState = "approved" | "pending" | "stale" | "none"

export interface ReviewRow {
  index: number
  narrationId?: string
  narration: NarrationData | null
  transcript: string
  hasTranscript: boolean
  approval: ApprovalState
  /** 按 RISK_ORDER 排序；没有讲稿时为空 */
  risks: PageRisk[]
  estimatedSeconds: number
  targetSeconds: number
  overtime: boolean
  outlinePage: CourseOutline["pages"][number] | null
  chapterTitle: string | null
  thumb?: AssetRef
  /** 涉及本页的进行中讲稿任务 */
  transcriptJob: SdocJob | null
  /** 本页最近一次讲稿任务失败时为该任务 */
  failedTranscriptJob: SdocJob | null
  /** 已配音；开启数字人（course.avatarEnabled）时还须已生成数字人且未过期 */
  produced: boolean
}

export function isJobActive(job: Pick<SdocJob, "status">): boolean {
  return job.status === "PENDING" || job.status === "RUNNING"
}

/** 任务是否涉及本页：本文档、未指定页（全部页）或指定页含本页 */
export function jobCovers(job: SdocJob, docUid: string, page: number): boolean {
  if (job.targetDoc?.uid !== docUid) return false
  const pages = job.input.pages
  return !Array.isArray(pages) || pages.includes(page)
}

/** 本文档某种类最近一次任务 */
export function latestJob(
  jobs: readonly SdocJob[],
  docUid: string,
  kind: SdocJobKind
): SdocJob | null {
  let latest: SdocJob | null = null
  for (const job of jobs) {
    if (job.kind !== kind || job.targetDoc?.uid !== docUid) continue
    if (!latest || job.createdAt > latest.createdAt) latest = job
  }
  return latest
}

function sortRisks(risks: PageRisk[]): PageRisk[] {
  return [...risks].sort((a, b) => RISK_ORDER.indexOf(a.code) - RISK_ORDER.indexOf(b.code))
}

/** 每页所在章节的标题；页不在任何章节时没有 */
function chapterTitles(outline: CourseOutline | null): Map<number, string> {
  const titles = new Map<number, string>()
  for (const chapter of outline?.chapters ?? []) {
    for (const page of chapter.pages) titles.set(page, chapter.title)
  }
  return titles
}

export interface BuildReviewRowsInput {
  doc: ReviewDoc
  /** 讲稿原文 → 讲稿哈希（异步算好的部分）；缺的页视为未通过 */
  hashes: Readonly<Record<string, string>>
  jobs: readonly SdocJob[]
}

/** 每页一行 */
export function buildReviewRows({ doc, hashes, jobs }: BuildReviewRowsInput): ReviewRow[] {
  const titles = chapterTitles(doc.outline)
  const avatarOn = doc.course.avatarEnabled === true
  const transcriptJobs = jobs.filter(
    (job) => job.kind === "TRANSCRIPT" && job.targetDoc?.uid === doc.uid
  )
  return doc.pages.map((page) => {
    const narration = unitData(doc.content, page.narration, narrationDataSchema)
    const transcript = narration?.transcript ?? ""
    const hasTranscript = transcript.trim() !== ""
    const outlinePage = doc.outline?.pages.find((item) => item.index === page.index) ?? null
    const targetSeconds = pageTargetSeconds(outlinePage, doc.course)
    const rate = pageRate(narration, doc.course)
    const hash = hashes[transcript]
    const approval: ApprovalState = !hasTranscript
      ? "none"
      : hash !== undefined && isApproved(narration, hash)
        ? "approved"
        : narration?.review?.status === "approved"
          ? "stale"
          : "pending"
    const risks =
      narration && hasTranscript ? sortRisks(pageRisks(narration, targetSeconds, rate)) : []
    const covering = transcriptJobs.filter((job) => jobCovers(job, doc.uid, page.index))
    const latest = covering.reduce<SdocJob | null>(
      (acc, job) => (!acc || job.createdAt > acc.createdAt ? job : acc),
      null
    )
    const avatar = narration?.avatar
    return {
      index: page.index,
      narrationId: page.narration,
      narration,
      transcript,
      hasTranscript,
      approval,
      risks,
      estimatedSeconds: readSeconds(transcript, rate),
      targetSeconds,
      overtime: risks.some((risk) => risk.code === "OVERTIME"),
      outlinePage,
      chapterTitle: titles.get(page.index) ?? null,
      thumb: page.thumb,
      transcriptJob: covering.find(isJobActive) ?? null,
      failedTranscriptJob: latest?.status === "FAILED" ? latest : null,
      produced:
        narration?.timing === "audio" &&
        (!avatarOn || Boolean(avatar && !avatar.stale && avatar.segments.length > 0))
    }
  })
}

/** 按筛选取行：risky 只留有风险的页 */
export function filterRows(rows: readonly ReviewRow[], filter: "all" | "risky"): ReviewRow[] {
  return filter === "risky" ? rows.filter((row) => row.risks.length > 0) : [...rows]
}

export interface ReviewProgress {
  /** 已通过的页 */
  approved: number
  /** 有讲稿的页（12-20 确认：进度只计有讲稿的页） */
  total: number
  /** 有风险的页 */
  risky: number
  /** 有风险且未通过的页（页签上的待处理数） */
  pendingRisky: number
}

export function reviewProgress(rows: readonly ReviewRow[]): ReviewProgress {
  let approved = 0
  let total = 0
  let risky = 0
  let pendingRisky = 0
  for (const row of rows) {
    if (row.hasTranscript) total++
    if (row.approval === "approved") approved++
    if (row.risks.length > 0) {
      risky++
      if (row.approval !== "approved") pendingRisky++
    }
  }
  return { approved, total, risky, pendingRisky }
}

/** 「全部通过（无风险的页）」的范围：有讲稿、无风险、未通过、没有进行中讲稿任务 */
export function approvableRows(rows: readonly ReviewRow[]): ReviewRow[] {
  return rows.filter(
    (row) =>
      row.hasTranscript &&
      row.risks.length === 0 &&
      row.approval !== "approved" &&
      row.transcriptJob === null
  )
}

/** 「全部通过」不可用的原因；可用时为 null */
export function approveAllBlocker(rows: readonly ReviewRow[]): string | null {
  const withTranscript = rows.filter((row) => row.hasTranscript)
  if (withTranscript.length > 0 && withTranscript.every((row) => row.transcriptJob !== null)) {
    return "讲稿生成中，完成后再通过"
  }
  if (approvableRows(rows).length === 0) return "没有可直接通过的页：无风险的页都已通过"
  return null
}

/** 单页「通过」不可用的原因；可用时为 null */
export function approveBlocker(row: ReviewRow, dirty: boolean): string | null {
  if (!row.hasTranscript) return "本页没有讲稿"
  if (row.transcriptJob) return "讲稿生成中"
  if (dirty) return "先保存讲稿（离开输入框即保存）"
  return null
}

/** 大纲状态：未生成、生成中、生成失败、草稿、已确认 */
export type OutlineState = "none" | "running" | "failed" | "draft" | "approved"

export function outlineStateOf(
  outline: CourseOutline | null,
  jobs: readonly SdocJob[],
  docUid: string
): OutlineState {
  const job = latestJob(jobs, docUid, "OUTLINE")
  if (job && isJobActive(job)) return "running"
  if (!outline) return job?.status === "FAILED" ? "failed" : "none"
  return outline.status
}

/** 「生成视频」要处理的页：已通过且还没有生成完（见 ReviewRow.produced）的页 */
export function productionRows(rows: readonly ReviewRow[]): ReviewRow[] {
  return rows.filter((row) => row.approval === "approved" && !row.produced)
}

/**
 * 「生成视频」不可用的原因（按顺序取第一条）；可用时为 null。数字人只在开启（avatarEnabled）时要求。
 * 不要求大纲存在或已确认（12-20 修订三）。
 */
export function generateCourseBlocker({
  rows,
  jobs,
  docUid,
  avatarEnabled,
  digitalHumanId
}: {
  rows: readonly ReviewRow[]
  jobs: readonly SdocJob[]
  docUid: string
  avatarEnabled: boolean
  digitalHumanId: string | undefined
}): string | null {
  if (!rows.some((row) => row.approval === "approved")) return "还没有通过的页"
  const busy = jobs.some(
    (job) =>
      job.targetDoc?.uid === docUid &&
      (job.kind === "TRANSCRIPT" || job.kind === "NARRATION" || job.kind === "AVATAR") &&
      isJobActive(job)
  )
  if (busy) return "任务进行中，完成后再生成"
  if (productionRows(rows).length === 0) return "通过的页都已生成"
  if (avatarEnabled && !digitalHumanId) return "先在课程设定中选择讲解数字人"
  return null
}

/** 「生成视频」确认框的预估：待生成页数、预计秒数（按讲稿字数估算）、将跳过的未通过页数 */
export function productionEstimate(rows: readonly ReviewRow[]) {
  const pages = productionRows(rows)
  return {
    pages: pages.map((row) => row.index),
    seconds: Math.round(pages.reduce((sum, row) => sum + row.estimatedSeconds, 0)),
    skipped: rows.filter((row) => row.hasTranscript && row.approval !== "approved").length
  }
}

/**
 * 扣费前的提示（#14419）：「N 页待生成配音与数字人，预计 X 秒、约 Y 积分」；未开启数字人时为「N 页待生成配音，…」。
 * 后端预估（与结算同源，未开启数字人时不计数字人）到了用它的秒数与积分；没到或取不到时用前端按字数估算的秒数，省略积分。
 */
export function productionPrompt(
  estimate: { pages: readonly number[]; seconds: number },
  remote: Pick<SdocCourseEstimate, "narrationSeconds" | "credits"> | null,
  avatarEnabled: boolean
): string {
  const seconds = remote ? remote.narrationSeconds : estimate.seconds
  const what = avatarEnabled ? "配音与数字人" : "配音"
  const head = `${estimate.pages.length} 页待生成${what}，预计 ${seconds} 秒`
  return remote ? `${head}、约 ${remote.credits} 积分` : head
}

/** 通过当前页后要选中的下一页：当前筛选下当前页之后第一张未通过的卡片，没有时为 null（保持选中） */
export function nextPendingIndex(rows: readonly ReviewRow[], current: number): number | null {
  const position = rows.findIndex((row) => row.index === current)
  for (const row of rows.slice(position + 1)) {
    if (row.hasTranscript && row.approval !== "approved") return row.index
  }
  return null
}

/** 页卡的可读名，如「第 3 页，待审核，2 个风险：疑似编造、超时，约 52 秒，目标 40 秒」 */
export function rowLabel(row: ReviewRow, riskName: (code: PageRiskCode) => string): string {
  const state =
    row.approval === "approved"
      ? "已通过"
      : row.approval === "stale"
        ? "已改稿，待重新通过"
        : row.approval === "pending"
          ? "待审核"
          : "无讲稿"
  const parts = [`第 ${row.index + 1} 页`, state]
  if (row.risks.length > 0) {
    parts.push(
      `${row.risks.length} 个风险：${row.risks.map((risk) => riskName(risk.code)).join("、")}`
    )
  }
  if (row.hasTranscript) {
    parts.push(`约 ${Math.round(row.estimatedSeconds)} 秒，目标 ${row.targetSeconds} 秒`)
  }
  return parts.join("，")
}

// ---- 大纲编辑：每次修改都回到草稿 ----

/** 大纲按章节分组：章节内页按页序排序，不在任何章节（或页序越界）的页列入未分章 */
export function outlineGroups(outline: CourseOutline, pageCount: number) {
  const assigned = new Set<number>()
  const chapters = outline.chapters.map((chapter) => {
    const pages = chapter.pages
      .filter((page) => page >= 0 && page < pageCount && !assigned.has(page))
      .sort((a, b) => a - b)
    for (const page of pages) assigned.add(page)
    return { title: chapter.title, pages }
  })
  const unassigned: number[] = []
  for (let page = 0; page < pageCount; page++) {
    if (!assigned.has(page)) unassigned.push(page)
  }
  return { chapters, unassigned }
}

function draft(outline: CourseOutline, patch: Partial<CourseOutline>): CourseOutline {
  return { ...outline, ...patch, status: "draft" }
}

/** 改本页的目标、要点或建议时长；大纲没有本页时新增一项（建议时长缺省取 fallbackSeconds） */
export function setOutlinePage(
  outline: CourseOutline,
  index: number,
  patch: Partial<Pick<CourseOutline["pages"][number], "goal" | "points" | "seconds">>,
  fallbackSeconds: number
): CourseOutline {
  const exists = outline.pages.some((page) => page.index === index)
  const pages = exists
    ? outline.pages.map((page) => (page.index === index ? { ...page, ...patch } : page))
    : [...outline.pages, { index, goal: "", points: [], seconds: fallbackSeconds, ...patch }].sort(
        (a, b) => a.index - b.index
      )
  return draft(outline, { pages })
}

/** 把页移到第 chapter 个章节；chapter 为 -1 时移出所有章节（未分章） */
export function movePageToChapter(
  outline: CourseOutline,
  page: number,
  chapter: number
): CourseOutline {
  const chapters = outline.chapters.map((item, i) => {
    const pages = item.pages.filter((p) => p !== page)
    return { ...item, pages: i === chapter ? [...pages, page].sort((a, b) => a - b) : pages }
  })
  return draft(outline, { chapters })
}

/** 章节上移（offset -1）或下移（offset 1）；越界时不变 */
export function moveChapter(outline: CourseOutline, index: number, offset: -1 | 1): CourseOutline {
  const target = index + offset
  const a = outline.chapters[index]
  const b = outline.chapters[target]
  if (!a || !b) return outline
  const chapters = [...outline.chapters]
  chapters[index] = b
  chapters[target] = a
  return draft(outline, { chapters })
}

export function renameChapter(outline: CourseOutline, index: number, title: string): CourseOutline {
  return draft(outline, {
    chapters: outline.chapters.map((item, i) => (i === index ? { ...item, title } : item))
  })
}

export function addChapter(outline: CourseOutline, title: string): CourseOutline {
  return draft(outline, { chapters: [...outline.chapters, { title, pages: [] }] })
}

/** 删除章节：只删空章节，非空时不变 */
export function removeChapter(outline: CourseOutline, index: number): CourseOutline {
  if ((outline.chapters[index]?.pages.length ?? 1) > 0) return outline
  return draft(outline, { chapters: outline.chapters.filter((_, i) => i !== index) })
}

/** 要点输入框文本 → 数组：以「、」或中英文逗号分隔，去空白与空项 */
export function splitPoints(text: string): string[] {
  return text
    .split(/[、,，]/u)
    .map((point) => point.trim())
    .filter(Boolean)
}
