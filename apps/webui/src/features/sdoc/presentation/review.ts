/**
 * 讲稿审核的纯逻辑（AAF-144 #14416，见 docs/task/v0.13/AAF-144/course-review-design.md「讲稿自检与审核状态」）：
 * 讲稿哈希、是否已通过、按字数估算朗读时长、本页目标时长、本页风险（AI 风险 + 读时推算的超时），以及「通过」要写入的审核状态；
 * 课程设定读取（courseOf）；审核门控只用于审核台「生成视频」（#14417，12-20 修订，由后端按 reviewedOnly 执行），单页操作不拦。
 * 规则与后端 NarrationText / ReviewState 一致，改动须两端同步。
 *
 * @author AaronZZH & Kiro
 */

import {
  type ContentLayer,
  type CourseOutline,
  type CourseSettings,
  type NarrationData,
  sectionDataSchema,
  type TranscriptReview,
  type TranscriptRiskCode,
  unitData
} from "../sense-ui/core/model/content.schema"

/** 每字朗读毫秒数（每秒 4 字），与按字数估算句子时间、导出静音时长同值 */
export const MS_PER_CHAR = 250
/** 估算朗读时长超过目标时长的该倍数即超时 */
export const OVERTIME_FACTOR = 1.3
/** 大纲与课程设定都没给时的单页目标时长（秒） */
export const DEFAULT_PAGE_SECONDS = 40

/** 本页风险：AI 标记的四类，加读时推算的超时 */
export type PageRiskCode = TranscriptRiskCode | "OVERTIME"

export interface PageRisk {
  code: PageRiskCode
  note: string
}

/** 本页大纲中参与目标时长的部分 */
export type OutlinePageTarget = Pick<CourseOutline["pages"][number], "seconds">

/** JS 正则的空白（与后端 NarrationText.isJsWhitespace 同一集合）；不带 g，test 无状态 */
const WHITESPACE = /\s/u

/**
 * 讲稿哈希：去首尾空白（trim）后 UTF-8 字节的 SHA-256，小写十六进制完整 64 位。
 * 与后端 NarrationText.transcriptHash 一致，审核通过即绑定这个值。
 */
export async function transcriptHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text.trim()))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

/** 本页已通过：review 为 approved 且绑定的哈希等于当前讲稿的哈希（hash 由调用方用 transcriptHash 算好） */
export function isApproved(
  narration: Pick<NarrationData, "review"> | null | undefined,
  hash: string
): boolean {
  const review = narration?.review
  return review?.status === "approved" && review.transcriptHash === hash
}

/** 按讲稿字数估算朗读秒数：非空白字符数（按码点）× 250 毫秒 ÷ 语速；语速不是正数时按 1.0 */
export function estimateSeconds(transcript: string, rate: number): number {
  let chars = 0
  for (const ch of transcript) {
    if (!WHITESPACE.test(ch)) chars++
  }
  const effectiveRate = Number.isFinite(rate) && rate > 0 ? rate : 1
  return (chars * MS_PER_CHAR) / effectiveRate / 1000
}

/** 本页目标时长（秒）：本页大纲的建议时长优先，其次课程设定的单页时长，都没有时 40 */
export function pageTargetSeconds(
  outlinePage?: OutlinePageTarget | null,
  course?: CourseSettings | null
): number {
  if (outlinePage && outlinePage.seconds > 0) return outlinePage.seconds
  if (course?.pageSeconds && course.pageSeconds > 0) return course.pageSeconds
  return DEFAULT_PAGE_SECONDS
}

/** 估算所用语速：课程设定的语速优先，其次本页上次配音的语速，都没有时 1.0 */
export function pageRate(
  narration: Pick<NarrationData, "voice"> | null | undefined,
  course?: CourseSettings | null
): number {
  if (course?.rate !== undefined) return course.rate
  const voiced = narration?.voice?.rate
  return voiced !== undefined && voiced > 0 ? voiced : 1
}

/**
 * 本页风险：AI 自检标记的风险（存于 transcriptMeta.risks），加按当前讲稿推算的超时
 * （估算秒数超过目标时长的 1.3 倍）。手改讲稿后超时立即重算，AI 风险保留到下次生成。
 */
export function pageRisks(
  narration: Pick<NarrationData, "transcript" | "transcriptMeta" | "voice">,
  targetSeconds: number,
  rate: number = pageRate(narration)
): PageRisk[] {
  const risks: PageRisk[] = (narration.transcriptMeta?.risks ?? []).map((risk) => ({
    code: risk.code,
    note: risk.note
  }))
  const estimated = estimateSeconds(narration.transcript, rate)
  if (estimated > targetSeconds * OVERTIME_FACTOR) {
    risks.push({
      code: "OVERTIME",
      note: `约 ${Math.round(estimated)} 秒，目标 ${targetSeconds} 秒`
    })
  }
  return risks
}

/** 「通过」要写入配音单元 data.review 的值：绑定当前讲稿哈希、通过人与时间 */
export function approvePatch(hash: string, userId: number | string, now: Date): TranscriptReview {
  return { status: "approved", transcriptHash: hash, by: userId, at: now.toISOString() }
}

/** 一键生成自动通过时后端写入的通过人（#14419，与后端 ReviewState.AUTO_REVIEWER 一致） */
export const AUTO_REVIEWER = "auto"

/** 本页的通过是否为一键生成的自动通过（显示「自动通过」） */
export function isAutoApproved(
  narration: Pick<NarrationData, "review"> | null | undefined
): boolean {
  return narration?.review?.status === "approved" && narration.review.by === AUTO_REVIEWER
}

/** 演示的课程设定：内容根 section 的 data.course；没有或形状不合法时为 null */
export function courseOf(content: ContentLayer): CourseSettings | null {
  return unitData(content, content.root, sectionDataSchema)?.course ?? null
}
