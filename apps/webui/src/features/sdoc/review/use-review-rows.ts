/**
 * 审核台的数据（AAF-144 #14418）：焦点文档（TanStack Query 文档缓存）→ 审核用的演示数据、每页一行与本文档任务。
 * 讲稿哈希经 Web Crypto 异步计算，按讲稿原文缓存在模块内（多处调用共享，同一讲稿只算一次）；派生行不存储，渲染时计算。
 *
 * @example
 * const review = useFocusedReview()
 * if (review) review.rows.map((row) => row.approval)
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import type { SdocDocSummary } from "../data/fixtures"
import { useSdocJobs } from "../data/queries"
import { transcriptHash } from "../presentation/review"
import { isOfType, SDOC_TYPE_CODES } from "../runtime/doc-types"
import type { SdocJob } from "../runtime/resolvers"
import { useFocusedDoc } from "../workspace/use-focused-doc"
import {
  buildReviewRows,
  REVIEW_JOB_KINDS,
  type ReviewDoc,
  type ReviewRow,
  reviewDocOf
} from "./review-rows"

/** 讲稿原文 → 哈希；超过上限时清空重来（只是缓存，丢了重算） */
const HASH_CACHE = new Map<string, string>()
const HASH_CACHE_MAX = 2000
const inflight = new Map<string, Promise<void>>()

function hashOnce(text: string): Promise<void> {
  const running = inflight.get(text)
  if (running) return running
  const task = transcriptHash(text)
    .then((hash) => {
      if (HASH_CACHE.size >= HASH_CACHE_MAX) HASH_CACHE.clear()
      HASH_CACHE.set(text, hash)
    })
    .finally(() => inflight.delete(text))
  inflight.set(text, task)
  return task
}

/** 各讲稿的哈希：已算好的立即可用，其余异步算完后重渲染 */
export function useTranscriptHashes(texts: readonly string[]): Readonly<Record<string, string>> {
  const [version, setVersion] = useState(0)
  const key = texts.join("\u0000")
  // biome-ignore lint/correctness/useExhaustiveDependencies: texts 由 key 代表，避免每次渲染新数组触发
  useEffect(() => {
    const missing = texts.filter((text) => !HASH_CACHE.has(text))
    if (missing.length === 0) return
    let cancelled = false
    void Promise.all(missing.map(hashOnce)).then(() => {
      if (!cancelled) setVersion((v) => v + 1)
    })
    return () => {
      cancelled = true
    }
  }, [key])
  // biome-ignore lint/correctness/useExhaustiveDependencies: version 变化表示缓存有新哈希
  return useMemo(() => {
    const hashes: Record<string, string> = {}
    for (const text of texts) {
      const hash = HASH_CACHE.get(text)
      if (hash !== undefined) hashes[text] = hash
    }
    return hashes
  }, [key, version])
}

/** 演示文档的审核数据：类型为演示即进审核台（12-20 修订，不以课程设定为前提） */
export function reviewDocOfSummary(doc: SdocDocSummary | null): ReviewDoc | null {
  if (!doc || !isOfType(doc, SDOC_TYPE_CODES.presentation)) return null
  return reviewDocOf(doc)
}

const NO_JOBS: SdocJob[] = []

export interface FocusedReview {
  doc: SdocDocSummary
  review: ReviewDoc
  rows: ReviewRow[]
  /** 本人最近的大纲、讲稿、配音、数字人任务（含已结束的） */
  jobs: SdocJob[]
}

/** 焦点文档的审核数据；焦点文档不进审核台时为 null */
export function useFocusedReview(): FocusedReview | null {
  const { doc } = useFocusedDoc()
  const review = useMemo(() => reviewDocOfSummary(doc), [doc])
  const { data: jobs } = useSdocJobs({ kinds: REVIEW_JOB_KINDS, enabled: review !== null })
  const texts = useMemo(
    () =>
      review
        ? review.pages.flatMap((page) => {
            const unit = page.narration ? review.content.units[page.narration] : undefined
            const transcript = unit?.data.transcript
            return typeof transcript === "string" && transcript.trim() ? [transcript] : []
          })
        : [],
    [review]
  )
  const hashes = useTranscriptHashes(texts)
  const jobList = jobs ?? NO_JOBS
  const rows = useMemo(
    () => (review ? buildReviewRows({ doc: review, hashes, jobs: jobList }) : []),
    [review, hashes, jobList]
  )
  if (!doc || !review) return null
  return { doc, review, rows, jobs: jobList }
}
