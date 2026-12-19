/**
 * 导出视频模块 sdoc.presentation-record（导出视频插件，浮层）：收到命令 presentation.record 时打开导出对话框。
 * 对焦点画板中的演示提交导出任务（AAF-144 #14407，submitSdocExport）：后端逐帧渲染分页画面，混入配音，
 * 按选项烧录字幕、叠加已生成的数字人视频，合成 MP4 存为平台文件（见 docs/design/sdoc/presentation.md「录制与视频导出」）。
 * 提交前提示就绪情况（已配音页数、数字人可用页数），不阻止导出：无配音页按估算时长静音导出。
 * 提交后显示该任务的进度与步骤（任务事件 sdoc.job.* 合进任务列表），成功后预览、下载与复制链接，失败可重试。
 * 关闭窗口不影响任务；任务也出现在导入窗口的任务列表中。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useBoolean } from "@aaf/hooks"
import { Clapperboard, Copy, Download, RotateCcw } from "lucide-react"
import { useEffect, useId, useMemo, useState } from "react"
import { toast } from "sonner"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { copyToClipboard } from "@/lib/utils/copy-to-clipboard"
import type { SdocDocSummary } from "../data/fixtures"
import {
  isJobFinished,
  useRetrySdocJob,
  useSdocJobEvents,
  useSdocJobs,
  useSubmitSdocExport
} from "../data/queries"
import { isOfType, SDOC_TYPE_CODES } from "../runtime/doc-types"
import { exportResultOf, type SdocExportResolution, type SdocJob } from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import {
  contentLayerSchema,
  narrationDataSchema,
  unitData
} from "../sense-ui/core/model/content.schema"
import { pagedViewSchema } from "../sense-ui/core/model/paged-view.schema"
import { compilePaged } from "../sense-ui/core/timeline/paged-timeline"
import { useFocusedDoc } from "../workspace/use-focused-doc"

const RESOLUTIONS: { value: SdocExportResolution; label: string }[] = [
  { value: "1080p", label: "1080p" },
  { value: "720p", label: "720p" }
]

/** 演示的就绪情况：总页数、已配音页数、数字人可用页数与预计时长 */
interface Readiness {
  total: number
  voiced: number
  avatars: number
  durationMs: number
}

/** 按分页视图逐页统计配音单元；内容层或分页视图不合法时为 null */
function readinessOf(doc: SdocDocSummary): Readiness | null {
  const content = contentLayerSchema.safeParse(doc.content)
  const view = pagedViewSchema.safeParse(doc.layouts?.paged)
  if (!content.success || !view.success) return null
  let voiced = 0
  let avatars = 0
  for (const page of view.data.pages) {
    const narration = unitData(content.data, page.narration, narrationDataSchema)
    if (narration?.timing === "audio") voiced += 1
    const avatar = narration?.avatar
    if (avatar && avatar.segments.length > 0 && !avatar.stale) avatars += 1
  }
  return {
    total: view.data.pages.length,
    voiced,
    avatars,
    durationMs: compilePaged(view.data, content.data).durationMs
  }
}

/** 毫秒 → 「X 分 Y 秒」 */
function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  return minutes > 0 ? `${minutes} 分 ${seconds % 60} 秒` : `${seconds} 秒`
}

/** 任务进行中时订阅任务事件；只在需要时挂载，避免常驻重复订阅 */
function JobEventsSubscriber() {
  useSdocJobEvents()
  return null
}

/** 结果视频的地址：平台文件 sys.file 优先（需鉴权，取 blob 地址），没有文件时用直接地址；取不到时为 null */
function useVideoUrl(job: SdocJob | undefined): string | null {
  const { assets } = useSdocRuntime()
  const result = job ? exportResultOf(job) : null
  const directUrl = result?.url
  const fileId = result?.fileId
  const [resolved, setResolved] = useState<string | null>(null)

  useEffect(() => {
    setResolved(null)
    if (!fileId) return
    let cancelled = false
    void assets.load({ source: "sys.file", id: fileId }).then((url) => {
      if (!cancelled) setResolved(url)
    })
    return () => {
      cancelled = true
    }
  }, [assets, fileId])

  return fileId ? resolved : (directUrl ?? null)
}

export function RecordDialog() {
  const { commands } = useSdocRuntime()
  const uid = useId()
  const { value: open, setValue: setOpen, onTrue: onOpen, onFalse: onClose } = useBoolean()
  const { doc } = useFocusedDoc()
  const isPresentation = isOfType(doc, SDOC_TYPE_CODES.presentation)
  const readiness = useMemo(
    () => (doc && isPresentation ? readinessOf(doc) : null),
    [doc, isPresentation]
  )

  const [resolution, setResolution] = useState<SdocExportResolution>("1080p")
  const subtitles = useBoolean(true)
  const avatar = useBoolean(true)
  const avatarAvailable = (readiness?.avatars ?? 0) > 0

  // 本窗口提交的任务；关闭窗口不清空，再打开仍显示其进度或结果
  const [jobUid, setJobUid] = useState<string | null>(null)
  const submit = useSubmitSdocExport()
  const retry = useRetrySdocJob()
  const { data: jobs } = useSdocJobs({ active: false, enabled: jobUid !== null })
  const job =
    jobs?.find((item) => item.uid === jobUid) ??
    (submit.data?.uid === jobUid ? submit.data : undefined)
  // 换了焦点演示时不显示别的演示的任务
  const shownJob = job && (!job.targetDoc || job.targetDoc.uid === doc?.uid) ? job : undefined
  const result = shownJob ? exportResultOf(shownJob) : null
  const videoUrl = useVideoUrl(shownJob)

  useEffect(
    () =>
      commands.subscribe(({ type }) => {
        if (type === "presentation.record") onOpen()
      }),
    [commands, onOpen]
  )

  const handleSubmit = () => {
    if (!doc || !isPresentation) return
    submit.mutate(
      {
        target: doc.uid,
        resolution,
        burnSubtitles: subtitles.value,
        avatar: avatar.value && avatarAvailable,
        idempotencyKey: crypto.randomUUID()
      },
      {
        onSuccess: (created) => setJobUid(created.uid),
        onError: (error) => toast.error("提交失败", { description: error.message })
      }
    )
  }

  const handleRetry = (failed: SdocJob) =>
    retry.mutate(failed.uid, {
      onSuccess: (retried) => setJobUid(retried.uid),
      onError: (error) => toast.error("重试失败", { description: error.message })
    })

  const handleCopy = async (url: string) => {
    try {
      await copyToClipboard(new URL(url, window.location.href).href)
      toast.success("已复制链接")
    } catch {
      toast.error("复制失败")
    }
  }

  return (
    <>
      {open && shownJob && !isJobFinished(shownJob.status) && <JobEventsSubscriber />}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>导出视频</DialogTitle>
            <DialogDescription>
              把焦点画板中的演示导出为
              MP4：后端逐帧渲染分页画面，混入配音，可烧录字幕并叠加数字人讲解。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            <p>
              演示：
              {isPresentation ? (
                <span className="font-medium">{doc?.title}</span>
              ) : (
                <span className="text-muted-foreground">焦点画板没有打开演示</span>
              )}
            </p>

            {shownJob ? (
              <div className="space-y-2">
                {!isJobFinished(shownJob.status) && (
                  <div className="space-y-1">
                    <Progress value={shownJob.progress} />
                    <p className="truncate text-muted-foreground text-xs tabular-nums">
                      {shownJob.status === "PENDING" ? "排队中" : `${shownJob.progress}%`}
                      {shownJob.step ? ` · ${shownJob.step}` : ""}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      关闭窗口不影响导出，可在任务列表中查看。
                    </p>
                  </div>
                )}

                {shownJob.status === "SUCCEEDED" &&
                  (videoUrl ? (
                    <div className="space-y-2">
                      {/* biome-ignore lint/a11y/useMediaCaption: 字幕按选项烧录在画面中 */}
                      <video
                        src={videoUrl}
                        controls
                        preload="metadata"
                        className="aspect-video w-full rounded-md bg-black"
                      />
                      {result?.durationMs !== undefined && (
                        <p className="text-muted-foreground text-xs">
                          时长 {formatDuration(result.durationMs)}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="rounded-md bg-muted px-3 py-2 text-muted-foreground text-xs">
                      已完成，在文件管理中查看
                    </p>
                  ))}

                {(shownJob.status === "FAILED" || shownJob.status === "CANCELLED") && (
                  <p className="text-destructive text-xs">
                    {shownJob.status === "CANCELLED"
                      ? "任务已取消"
                      : (shownJob.failureMessage ?? "导出失败")}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {readiness && (
                  <div className="space-y-0.5 rounded-md bg-muted px-3 py-2 text-muted-foreground text-xs">
                    <p>
                      已配音 {readiness.voiced} / {readiness.total} 页，数字人可用{" "}
                      {readiness.avatars} / {readiness.total} 页，预计{" "}
                      {formatDuration(readiness.durationMs)}
                    </p>
                    {readiness.voiced < readiness.total && <p>未配音的页按估算时长静音导出。</p>}
                  </div>
                )}

                <div className="space-y-1.5">
                  <p>分辨率</p>
                  <ToggleGroup
                    value={[resolution]}
                    onValueChange={(values: string[]) => {
                      const next = RESOLUTIONS.find(
                        (option) => option.value !== resolution && values.includes(option.value)
                      )
                      if (next) setResolution(next.value)
                    }}
                    variant="outline"
                    spacing={2}
                    className="grid w-full grid-cols-2 gap-2"
                  >
                    {RESOLUTIONS.map((option) => (
                      <ToggleGroupItem key={option.value} value={option.value}>
                        {option.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor={`${uid}-subtitles`}>烧录字幕</Label>
                  <Switch
                    id={`${uid}-subtitles`}
                    checked={subtitles.value}
                    onCheckedChange={subtitles.setValue}
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <Label htmlFor={`${uid}-avatar`}>叠加数字人</Label>
                    {!avatarAvailable && (
                      <p className="text-muted-foreground text-xs">先生成数字人</p>
                    )}
                  </div>
                  <Switch
                    id={`${uid}-avatar`}
                    checked={avatar.value && avatarAvailable}
                    disabled={!avatarAvailable}
                    onCheckedChange={avatar.setValue}
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>
              关闭
            </Button>
            {shownJob?.status === "SUCCEEDED" && videoUrl && (
              <>
                <Button variant="outline" onClick={() => void handleCopy(videoUrl)}>
                  <Copy className="size-4" />
                  复制链接
                </Button>
                <a
                  href={videoUrl}
                  download={`${doc?.title ?? "演示"}.mp4`}
                  className={buttonVariants()}
                >
                  <Download className="size-4" />
                  下载
                </a>
              </>
            )}
            {(shownJob?.status === "FAILED" || shownJob?.status === "CANCELLED") && (
              <Button disabled={retry.isPending} onClick={() => handleRetry(shownJob)}>
                <RotateCcw className="size-4" />
                重试
              </Button>
            )}
            {shownJob && isJobFinished(shownJob.status) && (
              <Button variant="outline" onClick={() => setJobUid(null)}>
                重新设置
              </Button>
            )}
            {!shownJob && (
              <Button disabled={!isPresentation || submit.isPending} onClick={handleSubmit}>
                <Clapperboard className="size-4" />
                {submit.isPending ? "提交中…" : "导出视频"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
