/**
 * AI 解读本页的纯逻辑（AAF-145 #14506，见 docs/task/v0.13/AAF-145/design.md「AI 解读」）：
 * - findPageInsight：页 section 下第一个 semantic = annotation、data.kind = insight 的子单元；
 * - withInsightData / withoutInsight：改写或删除解读单元（整份内容层经现有文档写入保存）；
 * - manualInsight：老师改写后的解读（来源记为 manual，去空白、丢空项、按上限截断条数）；编辑框文本与要点、术语互转；
 * - insightJobState：本页解读任务的进行中、失败与跳过原因（取本页最近一次 INSIGHT 任务）。
 *
 * @example
 * const found = findPageInsight(content, page.section)
 * if (found) save(withInsightData(content, found.id, manualInsight(found.insight, draft)))
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import { isJobActive, jobCovers } from "../review/review-rows"
import type { SdocJob, SdocJobKind } from "../runtime/resolvers"
import {
  type ContentLayer,
  type PageInsight,
  pageInsightSchema
} from "../sense-ui/core/model/content.schema"

/** 解读单元的语义类型 */
export const INSIGHT_SEMANTIC = "annotation"

/** 解读任务的种类（稳定引用，作查询键） */
export const INSIGHT_JOB_KINDS: SdocJobKind[] = ["INSIGHT"]

/** 字数与条数上限（与后端技能约定一致） */
export const INSIGHT_LIMITS = {
  summary: 120,
  points: 5,
  point: 30,
  terms: 5,
  explain: 40
} as const

/** 单元是否为解读注释 */
export function isInsightUnit(content: ContentLayer, id: string): boolean {
  const unit = content.units[id]
  return unit?.semantic === INSIGHT_SEMANTIC && unit.data.kind === "insight"
}

export interface PageInsightRef {
  /** 解读单元 id */
  id: string
  insight: PageInsight
}

/** 页 section 下的解读；没有页单元或没有解读时为 null */
export function findPageInsight(
  content: ContentLayer,
  sectionId: string | undefined
): PageInsightRef | null {
  if (!sectionId) return null
  for (const id of content.units[sectionId]?.children ?? []) {
    if (!isInsightUnit(content, id)) continue
    const parsed = pageInsightSchema.safeParse(content.units[id]?.data)
    if (parsed.success) return { id, insight: parsed.data }
  }
  return null
}

/** 解读是否没有任何内容（摘要、要点、术语都为空） */
export function isInsightEmpty(insight: PageInsight): boolean {
  return insight.summary.trim() === "" && insight.points.length === 0 && insight.terms.length === 0
}

/** 编辑中的解读 */
export interface InsightDraft {
  summary: string
  points: string[]
  terms: { term: string; explain: string }[]
}

/** 要点 → 编辑框文本：每行一条 */
export function pointsToText(points: readonly string[]): string {
  return points.join("\n")
}

/** 编辑框文本 → 要点：按行拆分，去空白与空行 */
export function pointsFromText(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

/** 术语 → 编辑框文本：每行「术语：解释」 */
export function termsToText(terms: InsightDraft["terms"]): string {
  return terms
    .map((item) => (item.explain ? `${item.term}：${item.explain}` : item.term))
    .join("\n")
}

/** 编辑框文本 → 术语：每行在第一个中文或英文冒号处分为术语与解释，没有冒号时整行为术语；去空白与空行 */
export function termsFromText(text: string): InsightDraft["terms"] {
  return text.split(/\r?\n/).flatMap((line) => {
    const at = line.search(/[：:]/)
    const term = (at < 0 ? line : line.slice(0, at)).trim()
    const explain = at < 0 ? "" : line.slice(at + 1).trim()
    return term ? [{ term, explain }] : []
  })
}

/** 老师改写后的解读：来源记为 manual，保留输入哈希与生成时间；去空白，丢掉空要点与无术语名的项，按上限截断条数 */
export function manualInsight(previous: PageInsight, draft: InsightDraft): PageInsight {
  return {
    ...previous,
    source: "manual",
    summary: draft.summary.trim(),
    points: draft.points
      .map((point) => point.trim())
      .filter(Boolean)
      .slice(0, INSIGHT_LIMITS.points),
    terms: draft.terms
      .map((item) => ({ term: item.term.trim(), explain: item.explain.trim() }))
      .filter((item) => item.term !== "")
      .slice(0, INSIGHT_LIMITS.terms)
  }
}

/** 改写解读单元的 data（保留 data 中未识别的字段）；单元不存在时不变 */
export function withInsightData(
  content: ContentLayer,
  unitId: string,
  insight: PageInsight
): ContentLayer {
  const unit = content.units[unitId]
  if (!unit) return content
  return {
    ...content,
    units: { ...content.units, [unitId]: { ...unit, data: { ...unit.data, ...insight } } }
  }
}

/** 删除解读单元，并从引用它的单元（页 section）的 children 中去掉；单元不存在时不变 */
export function withoutInsight(content: ContentLayer, unitId: string): ContentLayer {
  if (!content.units[unitId]) return content
  const units: ContentLayer["units"] = {}
  for (const [id, unit] of Object.entries(content.units)) {
    if (id === unitId) continue
    units[id] = unit.children?.includes(unitId)
      ? { ...unit, children: unit.children.filter((child) => child !== unitId) }
      : unit
  }
  return { ...content, units }
}

/** 后端跳过本页的原因：输入未变、人工修改过、生成失败、没有页单元 */
export type InsightSkipReason = "unchanged" | "manual" | "failed" | "noSection"

/** 页序：后端为整数（从 0 起）；经 JSON 往返成数字字符串时也认 */
const skipPageSchema = z.union([
  z.number().int(),
  z
    .string()
    .regex(/^\d+$/)
    .transform((value) => Number(value))
])

/**
 * 任务报告中的跳过列表：InsightRunner 写在 report.skipped，形如 [{page, label, reason}]（page 从 0 起）。
 * result.skipped 只是跳过的页数（数字），不含页序与原因，不从那里读。
 * 逐项校验：不是数组时为空，丢弃不合法的项（如未知原因），不因一项不合法丢掉其余。
 */
const skippedSchema = z
  .array(z.unknown())
  .catch([])
  .transform((items) =>
    items.flatMap((item) => {
      const parsed = z
        .object({
          page: skipPageSchema,
          reason: z.enum(["unchanged", "manual", "failed", "noSection"])
        })
        .safeParse(item)
      return parsed.success ? [parsed.data] : []
    })
  )

/** 本任务跳过某页的原因（取 report.skipped）；没有跳过该页时为 null */
export function insightSkipOf(job: SdocJob, page: number): InsightSkipReason | null {
  return skippedSchema.parse(job.report?.skipped).find((item) => item.page === page)?.reason ?? null
}

export const INSIGHT_SKIP_TEXT: Record<InsightSkipReason, string> = {
  unchanged: "内容未变，沿用已有解读",
  manual: "已人工修改，未覆盖",
  failed: "本页解读失败",
  noSection: "本页没有对应的页单元，无法解读"
}

export interface InsightJobState {
  /** 涉及本页的进行中解读任务 */
  active: SdocJob | null
  /** 本页最近一次解读任务失败时为该任务 */
  failed: SdocJob | null
  /** 本页最近一次解读任务成功但跳过了本页时的原因 */
  skipped: InsightSkipReason | null
}

/** 本页的解读任务状态：任务列表新的在前，按 createdAt 取最近一次 */
export function insightJobState(
  jobs: readonly SdocJob[],
  docUid: string,
  page: number
): InsightJobState {
  const covering = jobs.filter((job) => job.kind === "INSIGHT" && jobCovers(job, docUid, page))
  const active = covering.find(isJobActive) ?? null
  const latest = covering.reduce<SdocJob | null>(
    (acc, job) => (!acc || job.createdAt > acc.createdAt ? job : acc),
    null
  )
  const skipped = latest?.status === "SUCCEEDED" ? insightSkipOf(latest, page) : null
  return {
    active,
    failed: !active && latest?.status === "FAILED" ? latest : null,
    skipped: active ? null : skipped
  }
}
