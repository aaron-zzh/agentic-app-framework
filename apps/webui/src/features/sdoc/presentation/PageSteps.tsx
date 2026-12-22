/**
 * 选中页的制作步骤条：讲稿 → 配音 → 数字人，三步有先后依赖（有讲稿才能配音，配音后才能生成数字人）。
 * 每步一种状态：完成（勾）、过期（琥珀色感叹号）、待做（空心圆）、进行中（转圈）、失败（红叉），下方一行写来源或时长；
 * 再下一行为该步最近一次任务的状态：进行中写进度与当前步骤，失败写原因（悬停看全文）并可重试。
 * 配音与数字人可点击提交本页任务；讲稿由「起草讲稿…」弹层与属性区讲稿输入框处理，这里只显示状态。
 *
 * @example
 * const jobs = latestStepJobs(recentJobs, doc.uid, selected)
 * <PageSteps steps={pageStepsOf(narration, durationMs, jobs)} onRun={runPage} onRetry={retry} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { AlertCircle, Check, Circle, Loader2, RotateCw, X } from "lucide-react"
import { Fragment } from "react"
import { cn } from "@/lib/utils"
import type { SdocJob, SdocMediaKind } from "../runtime/resolvers"
import type { NarrationData } from "../sense-ui/core/model/content.schema"

export type PageStepState = "done" | "stale" | "todo" | "running" | "failed"

export interface PageStep {
  kind: SdocMediaKind
  label: string
  state: PageStepState
  /** 步骤下方的说明，如「AI」「12 秒」「已过期」 */
  detail: string
  /** 可点击执行（前置步骤已完成且未在进行中） */
  runnable: boolean
  /** 该步最近一次任务：进行中或失败时显示在步骤下方 */
  job?: SdocJob
}

/** 本页各步最近一次任务（按种类） */
export type PageStepJobs = Partial<Record<SdocMediaKind, SdocJob>>

const STEP_KINDS: ReadonlySet<string> = new Set(["TRANSCRIPT", "NARRATION", "AVATAR"])

function isRunning(job: SdocJob | undefined) {
  return job?.status === "PENDING" || job?.status === "RUNNING"
}

/** 各步最近一次任务：只取本文档、指定页含本页或未指定页（全部页）的 */
export function latestStepJobs(
  jobs: readonly SdocJob[],
  docUid: string,
  page: number
): PageStepJobs {
  const latest: PageStepJobs = {}
  for (const job of jobs) {
    if (job.targetDoc?.uid !== docUid || !STEP_KINDS.has(job.kind)) continue
    const pages = job.input.pages
    if (Array.isArray(pages) && !pages.includes(page)) continue
    const kind = job.kind as SdocMediaKind
    const current = latest[kind]
    if (!current || job.createdAt > current.createdAt) latest[kind] = job
  }
  return latest
}

/** 步骤状态：任务进行中或失败优先，否则看内容 */
function stateOf(job: SdocJob | undefined, fallback: PageStepState): PageStepState {
  if (isRunning(job)) return "running"
  if (job?.status === "FAILED") return "failed"
  return fallback
}

function seconds(ms: number) {
  return `${Math.max(1, Math.round(ms / 1000))} 秒`
}

/**
 * 由本页配音单元与各步最近任务推出三步状态。
 *
 * @param durationMs 本页时长（已配音时为实际音频时长）
 */
export function pageStepsOf(
  narration: NarrationData | null,
  durationMs: number,
  jobs: PageStepJobs
): PageStep[] {
  const hasTranscript = Boolean(narration?.transcript.trim())
  const voiced = narration?.timing === "audio"
  const avatar = narration?.avatar
  const source = narration?.transcriptMeta?.source
  return [
    {
      kind: "TRANSCRIPT",
      label: "讲稿",
      state: stateOf(jobs.TRANSCRIPT, hasTranscript ? "done" : "todo"),
      detail: !hasTranscript
        ? "未写"
        : source === "manual"
          ? "手动"
          : source === "ai"
            ? "AI"
            : "已写",
      runnable: false,
      job: jobs.TRANSCRIPT
    },
    {
      kind: "NARRATION",
      label: "配音",
      state: stateOf(jobs.NARRATION, voiced ? "done" : "todo"),
      detail: voiced ? seconds(durationMs) : hasTranscript ? "估算时长" : "需先写讲稿",
      runnable: hasTranscript && !isRunning(jobs.NARRATION),
      job: jobs.NARRATION
    },
    {
      kind: "AVATAR",
      label: "数字人",
      state: stateOf(jobs.AVATAR, avatar ? (avatar.stale ? "stale" : "done") : "todo"),
      detail: avatar ? (avatar.stale ? "已过期" : "已生成") : voiced ? "未生成" : "需先配音",
      runnable: voiced && !isRunning(jobs.AVATAR),
      job: jobs.AVATAR
    }
  ]
}

const STATE_STYLES: Record<PageStepState, string> = {
  done: "border-primary bg-primary text-primary-foreground",
  stale: "border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  todo: "border-muted-foreground/40 text-muted-foreground",
  running: "border-primary text-primary",
  failed: "border-destructive bg-destructive/10 text-destructive"
}

function StepIcon({ state }: { state: PageStepState }) {
  if (state === "done") return <Check className="size-3" />
  if (state === "stale") return <AlertCircle className="size-3" />
  if (state === "running") return <Loader2 className="size-3 animate-spin" />
  if (state === "failed") return <X className="size-3" />
  return <Circle className="size-2 fill-current opacity-0" />
}

/** 步骤下方的任务状态：进行中写进度与当前步骤，失败写原因并可重试；其余不显示 */
function StepJob({ job, onRetry }: { job: SdocJob; onRetry: (uid: string) => void }) {
  if (isRunning(job)) {
    const text =
      job.status === "PENDING" ? "排队中" : `${job.progress}%${job.step ? ` · ${job.step}` : ""}`
    return (
      <span title={text} className="block max-w-40 truncate text-[11px] text-primary tabular-nums">
        {text}
      </span>
    )
  }
  if (job.status !== "FAILED") return null
  const reason = job.failureMessage ?? "失败"
  return (
    <span className="flex max-w-40 items-center gap-1 text-[11px] text-destructive">
      <span title={reason} className="min-w-0 truncate">
        {reason}
      </span>
      <button
        type="button"
        onClick={() => onRetry(job.uid)}
        title="重试"
        aria-label="重试"
        className="shrink-0 rounded p-0.5 hover:bg-destructive/10"
      >
        <RotateCw className="size-3" />
      </button>
    </span>
  )
}

export function PageSteps({
  steps,
  onRun,
  onRetry
}: {
  steps: PageStep[]
  onRun: (kind: SdocMediaKind) => void
  onRetry: (uid: string) => void
}) {
  return (
    <ol className="flex items-start" aria-label="本页制作步骤">
      {steps.map((step, i) => {
        const body = (
          <>
            <span
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px]",
                STATE_STYLES[step.state]
              )}
            >
              <StepIcon state={step.state} />
            </span>
            <span className="flex flex-col items-start leading-tight">
              <span className="font-medium text-xs">{step.label}</span>
              <span
                className={cn(
                  "text-[11px] text-muted-foreground",
                  step.state === "stale" && "text-amber-600 dark:text-amber-400"
                )}
              >
                {step.detail}
              </span>
            </span>
          </>
        )
        return (
          <Fragment key={step.kind}>
            {i > 0 && (
              <li
                aria-hidden="true"
                className={cn(
                  "mx-2 mt-2.5 h-px w-6 shrink-0 bg-border",
                  steps[i - 1]?.state === "done" && "bg-primary/60"
                )}
              />
            )}
            <li
              aria-current={step.state === "running" ? "step" : undefined}
              className="flex flex-col gap-0.5"
            >
              {step.runnable ? (
                <button
                  type="button"
                  onClick={() => onRun(step.kind)}
                  title={`本页${step.state === "todo" ? "" : "重新"}${step.kind === "AVATAR" ? "生成数字人" : step.label}`}
                  className="flex items-start gap-1.5 rounded-md px-1 py-0.5 text-left hover:bg-muted"
                >
                  {body}
                </button>
              ) : (
                <span className="flex items-start gap-1.5 px-1 py-0.5">{body}</span>
              )}
              {step.job && (
                <span className="pl-7">
                  <StepJob job={step.job} onRetry={onRetry} />
                </span>
              )}
            </li>
          </Fragment>
        )
      })}
    </ol>
  )
}
