/**
 * 导入窗口下段：本人最近的异步任务（导入、讲稿、配音、数字人、导出，useSdocJobs，事件更新见 useSdocJobEvents）。
 * 每行显示标题或文件名、种类、状态、进度条与步骤；失败或已取消可「重试」，排队或处理中可「取消」，
 * 成功可「打开」（导出任务在新标签页打开结果视频，其余打开结果文档）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import { Progress } from "@/components/ui/progress"
import { ScrollArea } from "@/components/ui/scroll-area"
import { isJobFinished, useCancelSdocJob, useRetrySdocJob, useSdocJobs } from "../data/queries"
import {
  type AssetResolver,
  exportResultOf,
  type SdocJob,
  type SdocJobKind,
  type SdocJobStatus
} from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"

/** 任务种类的中文 */
export const JOB_KIND_LABELS: Record<SdocJobKind, string> = {
  IMPORT: "导入",
  OUTLINE: "大纲",
  TRANSCRIPT: "讲稿",
  NARRATION: "配音",
  AVATAR: "数字人",
  EXPORT: "导出",
  INSIGHT: "解读"
}

const STATUS_LABELS: Record<SdocJobStatus, string> = {
  PENDING: "排队中",
  RUNNING: "处理中",
  SUCCEEDED: "已完成",
  FAILED: "失败",
  CANCELLED: "已取消"
}

const STATUS_VARIANTS: Record<SdocJobStatus, "default" | "secondary" | "destructive" | "outline"> =
  {
    PENDING: "outline",
    RUNNING: "secondary",
    SUCCEEDED: "default",
    FAILED: "destructive",
    CANCELLED: "outline"
  }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** 任务行的标题：结果文档标题 → 输入的标题 → 第一个文件名（多个时带数量） */
export function jobLabel(job: SdocJob): string {
  if (job.targetDoc?.title) return job.targetDoc.title
  const title = job.input.title
  if (typeof title === "string" && title.trim()) return title
  const files = Array.isArray(job.input.files) ? job.input.files.filter(isRecord) : []
  const first = files[0]?.name
  if (typeof first === "string") return files.length > 1 ? `${first} 等 ${files.length} 个` : first
  return JOB_KIND_LABELS[job.kind]
}

/** 追加任务的提示 */
function modeLabel(job: SdocJob): string | null {
  return job.input.mode === "append" ? "追加" : null
}

function isJobKind(value: unknown): value is SdocJobKind {
  return typeof value === "string" && value in JOB_KIND_LABELS
}

/** 串联停止（#14419）：本任务成功但下一步提交被拒时，报告 chainStopped = {kind, reason}，记为「已停止串联：配音 — 原因」 */
function chainStoppedOf(job: SdocJob): string | null {
  const stopped = job.report?.chainStopped
  if (!isRecord(stopped)) return null
  const kind = stopped.kind
  const label = isJobKind(kind) ? JOB_KIND_LABELS[kind] : typeof kind === "string" ? kind : "下一步"
  const reason = typeof stopped.reason === "string" && stopped.reason ? stopped.reason : "提交失败"
  return `已停止串联：${label} — ${reason}`
}

/**
 * 报告中的提醒（跳过、截断、近似的内容）；配音、数字人因审核门控跳过的页（#14417）记为「未审核：第 2 页、第 5 页」；
 * 串联停止（#14419）追加在最后
 */
function warningsOf(job: SdocJob): string[] {
  const warnings = job.report?.warnings
  const list = Array.isArray(warnings)
    ? warnings.filter((item): item is string => typeof item === "string")
    : []
  const unreviewed = job.report?.unreviewed
  const labels = Array.isArray(unreviewed)
    ? unreviewed
        .map((item) => (isRecord(item) && typeof item.label === "string" ? item.label : null))
        .filter((label): label is string => label !== null)
    : []
  const stopped = chainStoppedOf(job)
  return [
    ...list,
    ...(labels.length > 0 ? [`未审核：${labels.join("、")}`] : []),
    ...(stopped ? [stopped] : [])
  ]
}

/** 导出任务：新标签页打开结果视频（平台文件优先，需鉴权取 blob；没有文件时用直接地址） */
export async function openExportedVideo(assets: AssetResolver, job: SdocJob) {
  const result = exportResultOf(job)
  const url =
    (result?.fileId ? await assets.load({ source: "sys.file", id: result.fileId }) : null) ??
    result?.url ??
    null
  if (!url) {
    toast.info("已完成，在文件管理中查看")
    return
  }
  window.open(url, "_blank", "noopener,noreferrer")
}

export function ImportJobList({
  enabled,
  onOpenDoc
}: {
  enabled: boolean
  onOpenDoc: (uid: string) => void
}) {
  const { data: jobs, isPending, isError } = useSdocJobs({ enabled })
  const { assets } = useSdocRuntime()
  const retry = useRetrySdocJob()
  const cancel = useCancelSdocJob()

  const fail = (action: string) => (error: Error) =>
    toast.error(`${action}失败`, { description: error.message })

  const openVideo = (job: SdocJob) => openExportedVideo(assets, job)

  if (isPending) return <p className="text-muted-foreground text-xs">读取任务…</p>
  if (isError) return <p className="text-destructive text-xs">任务读取失败</p>
  if (!jobs || jobs.length === 0) {
    return (
      <Empty className="border py-4">
        <EmptyDescription>还没有任务</EmptyDescription>
      </Empty>
    )
  }

  return (
    <ScrollArea className="max-h-[30vh]">
      <ul className="space-y-2 pr-2">
        {jobs.map((job) => {
          const docUid = job.targetDoc?.uid
          const warnings = warningsOf(job)
          const mode = modeLabel(job)
          return (
            <li key={job.uid} className="space-y-1.5 rounded-lg border px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm" title={jobLabel(job)}>
                  {jobLabel(job)}
                </span>
                <Badge variant="outline">{JOB_KIND_LABELS[job.kind]}</Badge>
                {mode && <Badge variant="outline">{mode}</Badge>}
                <Badge variant={STATUS_VARIANTS[job.status]}>{STATUS_LABELS[job.status]}</Badge>
              </div>
              {!isJobFinished(job.status) && (
                <div className="space-y-1">
                  <Progress value={job.progress} />
                  <p className="truncate text-muted-foreground text-xs tabular-nums">
                    {job.progress}%{job.step ? ` · ${job.step}` : ""}
                  </p>
                </div>
              )}
              {job.status === "FAILED" && job.failureMessage && (
                <p className="text-destructive text-xs">{job.failureMessage}</p>
              )}
              {job.status === "SUCCEEDED" && warnings.length > 0 && (
                <p className="text-muted-foreground text-xs">{warnings.join("；")}</p>
              )}
              <div className="flex justify-end gap-2">
                {(job.status === "FAILED" || job.status === "CANCELLED") && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={retry.isPending}
                    onClick={() => retry.mutate(job.uid, { onError: fail("重试") })}
                  >
                    重试
                  </Button>
                )}
                {!isJobFinished(job.status) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={cancel.isPending}
                    onClick={() => cancel.mutate(job.uid, { onError: fail("取消") })}
                  >
                    取消
                  </Button>
                )}
                {job.status === "SUCCEEDED" && job.kind === "EXPORT" && (
                  <Button size="sm" onClick={() => void openVideo(job)}>
                    打开
                  </Button>
                )}
                {job.status === "SUCCEEDED" && job.kind !== "EXPORT" && docUid && (
                  <Button size="sm" onClick={() => onOpenDoc(docUid)}>
                    打开
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </ScrollArea>
  )
}
