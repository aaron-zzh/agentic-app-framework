/**
 * 文档上传组件——拖拽 + 点击上传，支持进度展示
 *
 * 3D 模型（GLB、glTF）由资产管理维护（AAF-133 #13313）：选择或拖入时该项直接失败并引导到资产管理，不发请求；
 * 服务端同样拒收，失败原因原样展示。有资产管理查看权限时"资产管理"渲染为链接。
 * @author AaronZZH & Kiro
 */

"use client"

import { useQueryClient } from "@tanstack/react-query"
import { CheckCircle, Loader2, Upload, XCircle } from "lucide-react"
import Link from "next/link"
import { useCallback, useRef, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import {
  invalidateKnowledgeDocumentQueries,
  knowledgeApi
} from "@/lib/api/rest/knowledge/knowledge"
import { useEntityAccess } from "@/lib/api/rest/user/permission"
import { paths } from "@/lib/constants/paths"
import { cn } from "@/lib/utils/cn"
import { MODEL_3D_FILE_TYPES } from "../document-status"

const SUPPORTED_EXTENSIONS = new Set(["pdf", "docx", "md", "markdown", "html", "htm", "txt"])
const ACCEPT = Array.from(SUPPORTED_EXTENSIONS, (extension) => `.${extension}`).join(",")

/** 资产管理实体 slug，与 EntityDef asset-model 一致。 */
const ASSET_MODEL_SLUG = "asset-model"
const MODEL_UPLOAD_REJECTED = "3D 模型请在资产管理中上传"

function fileExtension(file: File): string | undefined {
  return file.name.split(".").pop()?.toLowerCase()
}

/** 上传前的本地校验，返回失败原因；通过返回 null。 */
function validateFile(file: File): string | null {
  const extension = fileExtension(file)
  if (extension !== undefined && MODEL_3D_FILE_TYPES.has(extension)) return MODEL_UPLOAD_REJECTED
  if (extension === undefined || !SUPPORTED_EXTENSIONS.has(extension)) return "不支持的文件格式"
  return null
}

interface UploadItem {
  id: string
  name: string
  progress: number
  status: "uploading" | "completed" | "failed"
  error?: string
  /** 3D 模型被拒，失败原因旁给资产管理入口 */
  isModel?: boolean
}

interface DocumentUploadProps {
  knowledgeBaseId: string
}

/** "资产管理"入口：有资产查看权限时为链接，否则为纯文本。 */
function AssetManagementEntry({ canView }: { canView: boolean }) {
  return canView ? (
    <Link href={paths.workspace.module(ASSET_MODEL_SLUG)} className="text-primary underline">
      资产管理
    </Link>
  ) : (
    <span>资产管理</span>
  )
}

export function DocumentUpload({ knowledgeBaseId }: DocumentUploadProps) {
  const [uploads, setUploads] = useState<UploadItem[]>([])
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const qc = useQueryClient()
  const { data: assetAccess } = useEntityAccess(ASSET_MODEL_SLUG)
  const canViewAssets = assetAccess?.read === true

  const uploadFile = useCallback(
    async (file: File) => {
      const id = `${Date.now()}-${file.name}`
      const invalidReason = validateFile(file)
      if (invalidReason) {
        setUploads((prev) => [
          ...prev,
          {
            id,
            name: file.name,
            progress: 0,
            status: "failed",
            error: invalidReason,
            isModel: invalidReason === MODEL_UPLOAD_REJECTED
          }
        ])
        return
      }

      setUploads((prev) => [...prev, { id, name: file.name, progress: 0, status: "uploading" }])

      try {
        await knowledgeApi.uploadDocument(knowledgeBaseId, file, (pct) => {
          setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, progress: pct } : u)))
        })
        setUploads((prev) =>
          prev.map((u) => (u.id === id ? { ...u, progress: 100, status: "completed" } : u))
        )
        await invalidateKnowledgeDocumentQueries(qc, knowledgeBaseId)
      } catch (err) {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === id ? { ...u, status: "failed", error: (err as Error).message } : u
          )
        )
      }
    },
    [knowledgeBaseId, qc]
  )

  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (!files) return
      Array.from(files).forEach(uploadFile)
    },
    [uploadFile]
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragging(false)
      handleFiles(e.dataTransfer.files)
    },
    [handleFiles]
  )

  return (
    <div className="space-y-3">
      {/* 拖拽区域 */}
      {/* biome-ignore lint/a11y/useSemanticElements: 拖拽上传区域需要 div */}
      <div
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 transition-colors",
          dragging
            ? "border-primary bg-primary/5"
            : "border-muted-foreground/25 hover:border-primary/50"
        )}
        role="button"
        tabIndex={0}
        aria-label="上传文件"
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter") inputRef.current?.click()
        }}
      >
        <Upload className="mb-2 size-8 text-muted-foreground" />
        <p className="font-medium text-sm">拖拽文件到此处，或点击选择</p>
      </div>
      <p className="text-center text-muted-foreground text-xs">
        支持 PDF、Word、Markdown、HTML、TXT。3D 模型请在「
        <AssetManagementEntry canView={canViewAssets} />
        」中上传
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      {/* 上传列表 */}
      {uploads.length > 0 && (
        <div className="space-y-2">
          {uploads.map((item) => (
            <div key={item.id} className="flex items-center gap-3 rounded-md border p-3">
              <StatusIcon status={item.status} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-sm">{item.name}</p>
                {item.status === "uploading" && (
                  <Progress value={item.progress} className="mt-1 h-1.5" />
                )}
                {item.error && (
                  <p className="text-destructive text-xs">
                    {item.error}
                    {item.isModel ? (
                      <>
                        ，前往 <AssetManagementEntry canView={canViewAssets} />
                      </>
                    ) : null}
                  </p>
                )}
              </div>
              <Badge
                variant={
                  item.status === "completed"
                    ? "default"
                    : item.status === "failed"
                      ? "destructive"
                      : "secondary"
                }
              >
                {item.status === "uploading"
                  ? `${item.progress}%`
                  : item.status === "completed"
                    ? "完成"
                    : "失败"}
              </Badge>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function StatusIcon({ status }: { status: UploadItem["status"] }) {
  switch (status) {
    case "uploading":
      return <Loader2 className="size-5 animate-spin text-primary" />
    case "completed":
      return <CheckCircle className="size-5 text-green-500" />
    case "failed":
      return <XCircle className="size-5 text-destructive" />
  }
}
