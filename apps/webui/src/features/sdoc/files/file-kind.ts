/**
 * 文件分类：按 MIME 类型（缺失时按扩展名）把平台文件分为图片、视频、音频、文档、压缩包与其他，
 * 供文件管理的类型筛选、图标与预览方式使用。
 *
 * @author AaronZZH & Kiro
 */

export type FileKind = "image" | "video" | "audio" | "document" | "archive" | "other"

export const FILE_KINDS: { key: FileKind; label: string }[] = [
  { key: "image", label: "图片" },
  { key: "video", label: "视频" },
  { key: "audio", label: "音频" },
  { key: "document", label: "文档" },
  { key: "archive", label: "压缩包" },
  { key: "other", label: "其他" }
]

const EXTENSIONS: Record<Exclude<FileKind, "other">, string[]> = {
  image: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"],
  video: ["mp4", "webm", "mov", "mkv", "avi"],
  audio: ["mp3", "wav", "ogg", "m4a", "flac", "aac"],
  document: ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv", "json"],
  archive: ["zip", "rar", "7z", "tar", "gz"]
}

const DOCUMENT_MIME = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument",
  "application/vnd.ms-",
  "application/json",
  "text/"
]
const ARCHIVE_MIME = [
  "application/zip",
  "application/x-7z",
  "application/x-rar",
  "application/gzip"
]

/** 文件的扩展名（小写，不含点）；没有时为空串 */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".")
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ""
}

export function fileKindOf(mimeType: string | null, name: string): FileKind {
  const mime = mimeType ?? ""
  if (mime.startsWith("image/")) return "image"
  if (mime.startsWith("video/")) return "video"
  if (mime.startsWith("audio/")) return "audio"
  if (DOCUMENT_MIME.some((prefix) => mime.startsWith(prefix))) return "document"
  if (ARCHIVE_MIME.some((prefix) => mime.startsWith(prefix))) return "archive"
  const ext = extensionOf(name)
  for (const [kind, list] of Object.entries(EXTENSIONS)) {
    if (list.includes(ext)) return kind as FileKind
  }
  return "other"
}

/** 浏览器能直接预览的：图片、视频、音频与 PDF */
export function canPreview(kind: FileKind, mimeType: string | null, name: string): boolean {
  if (kind === "image" || kind === "video" || kind === "audio") return true
  return mimeType === "application/pdf" || extensionOf(name) === "pdf"
}
