/**
 * 全局任务岛（驾驶舱外壳常驻，底栏上方居中，避开底栏收起后的展开把手）：用状态岛（components/ui/status-island）显示本人的智能文档异步任务，
 * 导入、讲稿、配音、数字人、导出都在这里，换文档、关面板后仍可见；悬停展开全部任务。
 *
 * - 数据只读 TanStack Query 的任务列表（useSdocJobs），进度与结束由 useSdocJobEvents（导入模块常驻订阅）更新，不复制进 Zustand；
 * - 显示：排队与处理中的任务，以及本次打开页面后结束、在 RECENT_MS 内的任务；关掉（完成自动淡出）的记在组件状态里；
 * - 操作：失败可重试，导出完成可打开视频，导入完成可打开文档。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useRef, useState } from "react"
import { toast } from "sonner"
import { type IslandTask, StatusIsland } from "@/components/ui/status-island"
import { isJobFinished, useRetrySdocJob, useSdocJobs } from "../data/queries"
import { JOB_KIND_LABELS, jobLabel, openExportedVideo } from "../import/ImportJobList"
import { INSIGHT_SKIP_TEXT, insightSkipOf } from "../insight/insight"
import type { SdocJob } from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { useOpenDoc } from "../workspace/use-open-doc"

/** 结束的任务在岛上停留的时长（完成的另由状态岛在 4 秒后淡出） */
const RECENT_MS = 60_000

/** 成功任务的说明：单页 AI 解读被跳过时说明原因（内容未变 / 已人工修改），不只写「已完成」 */
function succeededDetail(job: SdocJob): string {
  const pages = job.input.pages
  if (job.kind === "INSIGHT" && Array.isArray(pages) && pages.length === 1) {
    const page = pages[0]
    const reason = typeof page === "number" ? insightSkipOf(job, page) : null
    if (reason) return INSIGHT_SKIP_TEXT[reason]
  }
  return "已完成"
}

export function JobIsland() {
  const { data: jobs } = useSdocJobs()
  const { assets } = useSdocRuntime()
  const openDoc = useOpenDoc()
  const retry = useRetrySdocJob()
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set())
  // 页面打开时间：之前就已结束的任务不再弹出
  const mountedAt = useRef(Date.now())

  const dismiss = useCallback((id: string) => {
    setDismissed((current) => new Set(current).add(id))
  }, [])

  const toTask = (job: SdocJob): IslandTask => {
    const title = `${JOB_KIND_LABELS[job.kind]} · ${jobLabel(job)}`
    if (job.status === "FAILED") {
      return {
        id: job.uid,
        label: title,
        detail: job.failureMessage ?? "失败",
        status: "error",
        action: {
          label: "重试",
          onClick: () =>
            retry.mutate(job.uid, {
              onError: (error) => toast.error("重试失败", { description: error.message })
            })
        }
      }
    }
    if (job.status === "CANCELLED") {
      return { id: job.uid, label: title, detail: "已取消", status: "error" }
    }
    if (job.status === "SUCCEEDED") {
      const docUid = job.targetDoc?.uid
      const action =
        job.kind === "EXPORT"
          ? { label: "打开", onClick: () => void openExportedVideo(assets, job) }
          : job.kind === "IMPORT" && docUid
            ? { label: "打开", onClick: () => openDoc(docUid) }
            : undefined
      return { id: job.uid, label: title, detail: succeededDetail(job), status: "done", action }
    }
    return {
      id: job.uid,
      label: title,
      detail: job.status === "PENDING" ? "排队中" : job.step,
      status: "running",
      progress: job.status === "RUNNING" ? job.progress / 100 : undefined
    }
  }

  const now = Date.now()
  // 状态岛要旧的在前、显示最后一个
  const tasks = (jobs ?? [])
    .filter((job) => {
      if (dismissed.has(job.uid)) return false
      if (!isJobFinished(job.status)) return true
      const endedAt = Date.parse(job.updatedAt)
      return endedAt >= mountedAt.current && now - endedAt < RECENT_MS
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(toTask)

  // 底栏上方；底部面板拉得很高时最多到距顶 7rem，不贴窗口顶部（展开列表向上长，限高 50vh）
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[min(calc(var(--cockpit-panel-height,0px)+3.5rem),calc(100vh-7rem))] z-40 flex justify-center">
      <StatusIsland className="pointer-events-auto" tasks={tasks} onDismiss={dismiss} />
    </div>
  )
}
