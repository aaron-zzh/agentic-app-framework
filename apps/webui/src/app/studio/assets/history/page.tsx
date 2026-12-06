/**
 * /studio/assets/history——AIGC 任务历史，展示所有状态，失败可重试
 * @author AaronZZH & Kiro
 */

"use client"

import { useQuery } from "@tanstack/react-query"
import {
  Image as ImageIcon,
  Loader2,
  MoreHorizontal,
  PencilLine,
  RefreshCw,
  Trash2,
  Video,
  XCircle
} from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import VideoPlugin from "yet-another-react-lightbox/plugins/video"
import { Lightbox, useLightbox } from "@/components/lightbox"
import { GlassCard } from "@/components/studio"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { PromptDetailPopover } from "@/features/aigc/generation/PromptDetailPopover"
import {
  getMediaGenerationPath,
  isMediaTaskType,
  MODE_BY_TASK_TYPE
} from "@/features/studio/media-generation/types"
import { useCancelAigcTask } from "@/lib/api/rest/ai"
import { type AigcTaskEvent, useResubmitAigcTask } from "@/lib/api/rest/ai/aigc-task"
import { type PageResult, request } from "@/lib/api/rest/crud"

// ─── 类型 ───────────────────────────────────────────────────────────────────

type AigcTaskVO = AigcTaskEvent

// ─── Hook ───────────────────────────────────────────────────────────────────

function useAigcTaskHistory(page = 1, size = 40) {
  return useQuery({
    queryKey: ["aigc.task", "history", page] as const,
    queryFn: () => request<PageResult<AigcTaskVO>>(`/aigc/tasks?pageNo=${page}&pageSize=${size}`)
  })
}

// ─── 复用提示词→创作页路由 ────────────────────────────────────────────────────

function getReusePromptPath(task: AigcTaskVO): string {
  const mode = isMediaTaskType(task.type) ? MODE_BY_TASK_TYPE[task.type] : "image"
  return getMediaGenerationPath(mode, {
    prompt: task.prompt ?? undefined,
    model: task.model ?? undefined
  })
}

// ─── 任务卡片 ────────────────────────────────────────────────────────────────

function TaskCard({ task, onPreview }: { task: AigcTaskVO; onPreview: (url: string) => void }) {
  const router = useRouter()
  const cancelTask = useCancelAigcTask()
  const resubmitTask = useResubmitAigcTask()

  const handleResubmit = () => {
    resubmitTask.mutate(task, {
      onSuccess: (taskId) => toast.success(`再次生成任务已提交（#${taskId}）`)
    })
  }
  const handleReusePrompt = () => router.push(getReusePromptPath(task))

  const handleDelete = () => {
    cancelTask.mutate(task.id, {
      onError: () => toast.error("删除失败")
    })
  }

  const isVideo = task.type.includes("VIDEO")
  const isFail = task.status === "FAIL"
  const isPending = task.status === "PENDING" || task.status === "RUNNING"

  return (
    <GlassCard glow="none" className="overflow-hidden">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: 内部含 <button>，不能嵌套 <button> */}
      <div
        className="relative aspect-square bg-foreground/4"
        role={task.outputUrl && !isFail ? "button" : undefined}
        tabIndex={task.outputUrl && !isFail ? 0 : undefined}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button,[role=menuitem]")) return
          task.outputUrl && !isFail && onPreview(task.outputUrl)
        }}
        onKeyDown={(e) =>
          e.key === "Enter" && task.outputUrl && !isFail && onPreview(task.outputUrl)
        }
        style={task.outputUrl && !isFail ? { cursor: "zoom-in" } : undefined}
      >
        {task.outputUrl && !isFail ? (
          isVideo ? (
            <video
              src={task.outputUrl}
              className="pointer-events-none size-full object-cover"
              muted
              playsInline
            />
          ) : (
            // biome-ignore lint/performance/noImgElement: 缩略图
            <img
              src={task.outputUrl}
              alt={task.prompt ?? "生成结果"}
              className="size-full object-cover"
            />
          )
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-1.5 text-muted-foreground/40">
            {isFail ? (
              <>
                <XCircle className="size-8 text-rose-400/70" />
                <span className="text-rose-400/70 text-xs">生成失败</span>
              </>
            ) : isPending ? (
              <Loader2 className="size-8 animate-spin" />
            ) : isVideo ? (
              <Video className="size-8" />
            ) : (
              <ImageIcon className="size-8" />
            )}
          </div>
        )}

        {/* 成功/失败：三点菜单 */}
        {(task.status === "SUCCESS" || isFail) && (
          <div className="absolute top-1 right-1">
            <DropdownMenu>
              <DropdownMenuTrigger
                className="flex size-6 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm hover:bg-black/60"
                onClick={(e) => e.stopPropagation()}
              >
                <MoreHorizontal className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={handleResubmit}
                  disabled={!task.prompt || resubmitTask.isPending}
                >
                  <RefreshCw className="mr-2 size-3.5" />
                  再次生成
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleReusePrompt} disabled={!task.prompt}>
                  <PencilLine className="mr-2 size-3.5" />
                  复用提示词
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleDelete()
                  }}
                  disabled={cancelTask.isPending}
                >
                  <Trash2 className="mr-2 size-3.5" />
                  删除
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      {/* 信息 */}
      <div className="space-y-1 p-2">
        <div className="flex items-start gap-1">
          <p className="line-clamp-2 flex-1 text-xs leading-tight">{task.prompt || "—"}</p>
          {task.prompt ? (
            <PromptDetailPopover
              prompt={task.prompt}
              model={task.model}
              onReuse={handleReusePrompt}
              triggerClassName="-mt-1 -mr-1"
            />
          ) : null}
        </div>
        {isFail && task.errorMsg && (
          <p className="line-clamp-1 text-[10px] text-rose-400">{task.errorMsg}</p>
        )}
      </div>
    </GlassCard>
  )
}

// ─── 页面 ────────────────────────────────────────────────────────────────────

export default function StudioAssetsHistoryPage() {
  const { data, isLoading } = useAigcTaskHistory()
  const items = data?.list ?? []

  const slides = items
    .filter((t) => t.status === "SUCCESS" && t.outputUrl)
    .map((t) =>
      t.type.includes("VIDEO")
        ? { type: "video" as const, sources: [{ src: t.outputUrl as string, type: "video/mp4" }] }
        : { src: t.outputUrl as string }
    )

  const { open, index, onOpen, onClose } = useLightbox(slides)

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <header>
        <h1 className="font-semibold text-xl">生成历史</h1>
        <p className="mt-1 text-muted-foreground text-sm">
          所有生成任务，可查看提示词、再次生成或复用提示词
        </p>
      </header>

      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="py-20 text-center text-muted-foreground text-sm">暂无生成记录</div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((task) => (
            <TaskCard key={task.id} task={task} onPreview={onOpen} />
          ))}
        </div>
      )}

      <Lightbox open={open} index={index} slides={slides} close={onClose} plugins={[VideoPlugin]} />
    </div>
  )
}
