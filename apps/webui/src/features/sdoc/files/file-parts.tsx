/**
 * 文件管理的小部件：按分类取图标、格式化上传时间、缩略图（图片显示原图，其他显示分类图标）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { File, FileArchive, FileText, Film, Image, Music } from "lucide-react"
import { useState } from "react"
import type { FileRecord } from "@/lib/api/rest/system/file"
import { cn } from "@/lib/utils"
import { type FileKind, fileKindOf } from "./file-kind"

const KIND_ICONS: Record<FileKind, typeof File> = {
  image: Image,
  video: Film,
  audio: Music,
  document: FileText,
  archive: FileArchive,
  other: File
}

/** 分类的图标颜色：一眼区分类型，不抢内容 */
const KIND_COLORS: Record<FileKind, string> = {
  image: "text-emerald-500",
  video: "text-rose-500",
  audio: "text-violet-500",
  document: "text-sky-500",
  archive: "text-amber-500",
  other: "text-muted-foreground"
}

export function FileKindIcon({ kind, className }: { kind: FileKind; className?: string }) {
  const Icon = KIND_ICONS[kind]
  return <Icon aria-hidden="true" className={cn("size-4", KIND_COLORS[kind], className)} />
}

const TIME_FORMAT = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit"
})

export function formatTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : TIME_FORMAT.format(date)
}

/** 缩略图：图片显示原图（懒加载，失败时退回图标），其他类型显示分类图标 */
export function FileThumb({ file, className }: { file: FileRecord; className?: string }) {
  const kind = fileKindOf(file.mimeType, file.originalName)
  const [broken, setBroken] = useState(false)
  return (
    <div className={cn("flex items-center justify-center overflow-hidden bg-muted", className)}>
      {kind === "image" && !broken ? (
        // biome-ignore lint/performance/noImgElement: 平台文件地址，不经 next/image
        <img
          src={file.url}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setBroken(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <FileKindIcon kind={kind} className="size-8" />
      )}
    </div>
  )
}
