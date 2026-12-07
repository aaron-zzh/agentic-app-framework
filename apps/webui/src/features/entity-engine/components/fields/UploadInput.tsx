/**
 * 文件上传字段适配器——基于 useFileUpload，经 FieldProps.onChange 回写表单值
 * @author AaronZZH & Kiro
 *
 * - 声明 `writeKey`：表单值为上传结果对象（fileId、文件名、大小、格式），提交时由 FormView 按 writeKey 写入 fileId
 * - 未声明 `writeKey`：表单值为文件 URL（多选为 URL 数组），与原 FieldUpload 契约一致
 * - 声明 `uploadEndpoint`：上传走该后端端点，跳过 OSS 直传
 * - 替换与移除只改表单值，不调用远端删除；旧文件由业务服务在提交后释放
 * - 上传进行中向 FormView 登记，表单拒绝提交
 *
 * @example
 * ```json
 * { "type": "upload", "name": "file", "accept": ".glb,.gltf", "maxSize": 52428800,
 *   "uploadEndpoint": "/api/asset/models/files", "writeKey": "fileId" }
 * ```
 */

"use client"

import { useEffect, useId, useRef, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { type UploadResult, useFileUpload } from "@/lib/hooks/use-file-upload"
import type { FieldProps, UploadField } from "../../types"
import { useEntityFormRuntime } from "../form/form-runtime-context"

/** writeKey 模式下的表单值 */
export interface UploadedFileValue {
  fileId: number | string
  name?: string
  size?: number
  format?: string
}

interface DisplayFile {
  key: string
  name: string
  size?: number
  format?: string
  url?: string
}

const DEFAULT_MAX_SIZE = 10 * 1024 * 1024

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** 按 accept 规则（扩展名、MIME、通配 MIME）预检文件类型。 */
function matchesAccept(file: File, accept?: string): boolean {
  if (!accept) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept
    .split(",")
    .map((rule) => rule.trim().toLowerCase())
    .filter((rule) => rule.length > 0)
    .some((rule) => {
      if (rule.startsWith(".")) return name.endsWith(rule)
      if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1))
      return type === rule
    })
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === "CanceledError" || error.name === "AbortError")
}

function toDisplayFile(item: unknown): DisplayFile | null {
  if (typeof item === "string" && item.length > 0) {
    return { key: item, name: item.split("/").pop() || item, url: item }
  }
  if (typeof item === "number") return { key: String(item), name: `文件 #${item}` }
  if (isRecord(item)) {
    const id = item.fileId ?? item.id ?? item.url
    const name = item.name ?? item.fileName ?? item.originalName
    const size = item.size ?? item.fileSize
    return {
      key: String(id ?? name ?? "file"),
      name: typeof name === "string" ? name : id != null ? `文件 #${String(id)}` : "已上传文件",
      ...(typeof size === "number" ? { size } : {}),
      ...(typeof item.format === "string" ? { format: item.format } : {}),
      ...(typeof item.url === "string" ? { url: item.url } : {})
    }
  }
  return null
}

function toFormValue(result: UploadResult, byFileId: boolean): UploadedFileValue | string {
  if (!byFileId) return result.url
  return {
    fileId: result.fileId,
    name: result.name,
    size: result.size,
    ...(result.format ? { format: result.format } : {})
  }
}

/** 文件上传字段 */
export function UploadInput({ name, value, onChange, error, disabled, field }: FieldProps) {
  const uploadField = field as UploadField
  const multiple = uploadField.multiple ?? false
  const byFileId = Boolean(uploadField.writeKey)
  const maxSize = uploadField.maxSize ?? DEFAULT_MAX_SIZE
  // 未声明 accept 时沿用原 FieldUpload 默认的图片类型
  const accept = uploadField.accept ?? (byFileId ? undefined : "image/*")
  const runtime = useEntityFormRuntime()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const { upload, cancel, uploading, progress } = useFileUpload({
    endpoint: uploadField.uploadEndpoint
  })

  // 上传进行中登记到表单，卸载时撤销登记
  const setUploadPending = runtime?.setUploadPending
  useEffect(() => {
    setUploadPending?.(name, uploading)
  }, [name, uploading, setUploadPending])
  useEffect(() => () => setUploadPending?.(name, false), [name, setUploadPending])

  const items = (Array.isArray(value) ? value : [value])
    .map(toDisplayFile)
    .filter((item): item is DisplayFile => item !== null)
  const hasValue = items.length > 0
  const showImagePreview = !byFileId && Boolean(accept?.includes("image"))

  const handleFiles = async (files: File[]) => {
    if (files.length === 0) return
    setUploadError(null)
    const rejected = files.find((file) => !matchesAccept(file, accept))
    if (rejected) {
      setUploadError(`不支持的文件类型：${rejected.name}`)
      return
    }
    const oversized = files.find((file) => file.size > maxSize)
    if (oversized) {
      setUploadError(`文件超过 ${formatSize(maxSize)} 上限：${oversized.name}`)
      return
    }
    try {
      if (multiple) {
        const current = Array.isArray(value) ? value : []
        const results: (UploadedFileValue | string)[] = []
        for (const file of files) {
          results.push(toFormValue(await upload(file), byFileId))
        }
        onChange([...current, ...results])
      } else {
        // 替换只改表单值，不删除远端旧文件
        onChange(toFormValue(await upload(files[0]), byFileId))
      }
    } catch (err) {
      if (isAbortError(err)) return
      setUploadError(err instanceof Error && err.message ? err.message : "上传失败，请检查网络后重试")
    }
  }

  const handleRemove = (key: string) => {
    setUploadError(null)
    if (!multiple) {
      onChange("")
      return
    }
    const current = Array.isArray(value) ? value : []
    onChange(current.filter((item) => toDisplayFile(item)?.key !== key))
  }

  return (
    <div className="flex flex-col gap-1.5">
      {field.label ? (
        <Label htmlFor={inputId}>{field.label}</Label>
      ) : null}
      <input
        id={inputId}
        ref={inputRef}
        name={name}
        type="file"
        className="hidden"
        accept={accept}
        multiple={multiple}
        disabled={disabled || uploading}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ""
          void handleFiles(multiple ? files : files.slice(0, 1))
        }}
      />

      {hasValue ? (
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.key} className="flex items-center gap-2 rounded-md border px-3 py-2">
              {showImagePreview && item.url ? (
                // biome-ignore lint/performance/noImgElement: 上传结果为任意远程 URL
                <img src={item.url} alt={item.name} className="size-10 rounded object-cover" />
              ) : null}
              <span className="min-w-0 flex-1 truncate text-sm">{item.name}</span>
              {item.size !== undefined ? (
                <span className="text-muted-foreground text-xs">{formatSize(item.size)}</span>
              ) : null}
              {item.format ? <Badge variant="secondary">{item.format}</Badge> : null}
              {!disabled && multiple ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={uploading}
                  onClick={() => handleRemove(item.key)}
                >
                  移除
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {uploading ? (
        <div className="flex items-center gap-2">
          <Progress value={progress} className="flex-1" />
          <span className="text-muted-foreground text-xs">{progress}%</span>
          <Button type="button" variant="ghost" size="sm" onClick={cancel}>
            取消
          </Button>
        </div>
      ) : null}

      {!disabled && !uploading ? (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => inputRef.current?.click()}
          >
            {!multiple && hasValue ? "替换文件" : uploadError ? "重新选择" : "选择文件"}
          </Button>
          {!multiple && hasValue && !field.required ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleRemove(items[0].key)}
            >
              移除
            </Button>
          ) : null}
          <span className="text-muted-foreground text-xs">最大 {formatSize(maxSize)}</span>
        </div>
      ) : null}

      {field.description ? (
        <p className="text-muted-foreground text-xs">{field.description}</p>
      ) : null}
      {uploadError ? <p className="text-destructive text-xs">{uploadError}</p> : null}
      {error && !uploadError ? <p className="text-destructive text-xs">{error}</p> : null}
    </div>
  )
}
