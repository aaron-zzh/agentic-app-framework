/**
 * 文件详情面板：预览（图片、视频、音频、PDF；其他类型显示图标）与信息（类型、大小、上传时间、存储键），
 * 操作有下载、复制链接与删除。面板在文件管理视图右侧，画板窄时浮在列表上方。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Copy, Download, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import type { FileRecord } from "@/lib/api/rest/system/file"
import { cn } from "@/lib/utils"
import { formatBytes } from "../sense-ui/widgets/file-upload"
import { canPreview, extensionOf, FILE_KINDS, fileKindOf } from "./file-kind"
import { FileKindIcon, formatTime } from "./file-parts"

function Preview({ file }: { file: FileRecord }) {
  const kind = fileKindOf(file.mimeType, file.originalName)
  if (!canPreview(kind, file.mimeType, file.originalName)) {
    return (
      <div className="flex aspect-[4/3] items-center justify-center rounded-lg bg-muted">
        <FileKindIcon kind={kind} className="size-12" />
      </div>
    )
  }
  switch (kind) {
    case "image":
      return (
        // biome-ignore lint/performance/noImgElement: 平台文件地址，不经 next/image
        <img
          src={file.url}
          alt={file.originalName}
          className="max-h-72 w-full rounded-lg bg-muted object-contain"
        />
      )
    case "video":
      return (
        // biome-ignore lint/a11y/useMediaCaption: 用户上传的视频没有字幕轨
        <video src={file.url} controls className="max-h-72 w-full rounded-lg bg-black" />
      )
    case "audio":
      return (
        // biome-ignore lint/a11y/useMediaCaption: 用户上传的音频没有字幕轨
        <audio src={file.url} controls className="w-full" />
      )
    default:
      return (
        <iframe
          src={file.url}
          title={file.originalName}
          className="aspect-[3/4] w-full rounded-lg border bg-white"
        />
      )
  }
}

export function FileDetails({
  file,
  onClose,
  onDelete,
  className
}: {
  file: FileRecord
  onClose: () => void
  onDelete: () => void
  className?: string
}) {
  const kind = fileKindOf(file.mimeType, file.originalName)
  const rows: [string, string][] = [
    [
      "类型",
      `${FILE_KINDS.find((item) => item.key === kind)?.label ?? "其他"}${extensionOf(file.originalName) ? ` · ${extensionOf(file.originalName).toUpperCase()}` : ""}`
    ],
    ["MIME", file.mimeType ?? "未知"],
    ["大小", formatBytes(file.size)],
    ["上传时间", formatTime(file.createTime)],
    ["存储键", file.key]
  ]
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(new URL(file.url, window.location.origin).toString())
      toast.success("已复制链接")
    } catch {
      toast.error("复制失败")
    }
  }

  return (
    <aside
      aria-label="文件详情"
      className={cn("flex w-80 shrink-0 flex-col border-l bg-background", className)}
    >
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <h3 className="min-w-0 flex-1 truncate font-medium text-sm" title={file.originalName}>
          {file.originalName}
        </h3>
        <Button variant="ghost" size="icon-sm" aria-label="关闭详情" onClick={onClose}>
          <X />
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <Preview key={file.id} file={file} />
        <dl className="space-y-2 text-xs">
          {rows.map(([label, value]) => (
            <div key={label} className="flex gap-3">
              <dt className="w-16 shrink-0 text-muted-foreground">{label}</dt>
              <dd className="min-w-0 flex-1 break-all">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="flex gap-2 border-t p-3">
        <Button
          size="sm"
          className="flex-1"
          nativeButton={false}
          render={
            // biome-ignore lint/a11y/useAnchorContent: 内容由 Button 的子元素提供
            <a href={file.url} download={file.originalName} target="_blank" rel="noreferrer" />
          }
        >
          <Download />
          下载
        </Button>
        <Button size="sm" variant="outline" aria-label="复制链接" onClick={copyLink}>
          <Copy />
        </Button>
        <Button size="sm" variant="outline" aria-label="删除" onClick={onDelete}>
          <Trash2 className="text-destructive" />
        </Button>
      </div>
    </aside>
  )
}
