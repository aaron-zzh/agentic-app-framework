/**
 * 文件统计（纯函数）：按分类汇总数量与占用，按周、月、年汇总上传量，取最大与最近的文件。
 * 后端没有统计接口，前端取当前用户的全部文件记录后自己算；文件很多时应改为后端统计。
 *
 * @author AaronZZH & Kiro
 */

import type { FileRecord } from "@/lib/api/rest/system/file"
import { FILE_KINDS, type FileKind, fileKindOf } from "./file-kind"

export interface KindStat {
  kind: FileKind
  label: string
  count: number
  bytes: number
}

export type ActivityPeriod = "week" | "month" | "year"

export interface ActivityBucket {
  label: string
  /** 各分类在该时段上传的字节数 */
  bytes: Record<FileKind, number>
  count: number
}

export interface FileStats {
  count: number
  bytes: number
  /** 本月新增 */
  monthCount: number
  monthBytes: number
  kinds: KindStat[]
  largest: FileRecord[]
  recent: FileRecord[]
}

const emptyBytes = (): Record<FileKind, number> =>
  Object.fromEntries(FILE_KINDS.map((item) => [item.key, 0])) as Record<FileKind, number>

export function summarizeFiles(files: FileRecord[], now = new Date()): FileStats {
  const kinds = new Map<FileKind, KindStat>(
    FILE_KINDS.map((item) => [item.key, { kind: item.key, label: item.label, count: 0, bytes: 0 }])
  )
  let bytes = 0
  let monthCount = 0
  let monthBytes = 0
  for (const file of files) {
    bytes += file.size
    const stat = kinds.get(fileKindOf(file.mimeType, file.originalName))
    if (stat) {
      stat.count += 1
      stat.bytes += file.size
    }
    const time = new Date(file.createTime)
    if (time.getFullYear() === now.getFullYear() && time.getMonth() === now.getMonth()) {
      monthCount += 1
      monthBytes += file.size
    }
  }
  const byTime = (a: FileRecord, b: FileRecord) =>
    new Date(b.createTime).getTime() - new Date(a.createTime).getTime()
  return {
    count: files.length,
    bytes,
    monthCount,
    monthBytes,
    kinds: [...kinds.values()],
    largest: [...files].sort((a, b) => b.size - a.size).slice(0, 5),
    recent: [...files].sort(byTime).slice(0, 5)
  }
}

/** 时段起点：周按周一，月按 1 日，年按 1 月 1 日（本地时间） */
function periodStart(date: Date, period: ActivityPeriod): Date {
  if (period === "year") return new Date(date.getFullYear(), 0, 1)
  if (period === "month") return new Date(date.getFullYear(), date.getMonth(), 1)
  const day = (date.getDay() + 6) % 7
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - day)
}

function shift(start: Date, period: ActivityPeriod, steps: number): Date {
  if (period === "year") return new Date(start.getFullYear() + steps, 0, 1)
  if (period === "month") return new Date(start.getFullYear(), start.getMonth() + steps, 1)
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + steps * 7)
}

function bucketLabel(start: Date, period: ActivityPeriod): string {
  if (period === "year") return `${start.getFullYear()}`
  if (period === "month") return `${start.getFullYear() % 100}/${start.getMonth() + 1}`
  return `${start.getMonth() + 1}/${start.getDate()}`
}

/** 最近若干时段的上传量：周取 8 周，月取 12 个月，年取 5 年；早于范围的不计 */
export function uploadActivity(
  files: FileRecord[],
  period: ActivityPeriod,
  now = new Date()
): ActivityBucket[] {
  const size = period === "week" ? 8 : period === "month" ? 12 : 5
  const current = periodStart(now, period)
  const starts = Array.from({ length: size }, (_, i) => shift(current, period, i - size + 1))
  const buckets: ActivityBucket[] = starts.map((start) => ({
    label: bucketLabel(start, period),
    bytes: emptyBytes(),
    count: 0
  }))
  const first = starts[0]?.getTime() ?? 0
  for (const file of files) {
    const time = new Date(file.createTime)
    if (Number.isNaN(time.getTime()) || time.getTime() < first) continue
    const start = periodStart(time, period).getTime()
    const index = starts.findIndex((item) => item.getTime() === start)
    const bucket = buckets[index]
    if (!bucket) continue
    bucket.bytes[fileKindOf(file.mimeType, file.originalName)] += file.size
    bucket.count += 1
  }
  return buckets
}
