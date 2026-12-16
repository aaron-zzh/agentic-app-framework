/**
 * useFileUpload——通用文件上传 hook
 * @author AaronZZH & Kiro
 *
 * 统一上传链路：
 * - 默认 → 后端 POST /api/system/files/upload（存储类型由后端 aaf.storage.type 决定，local/s3/oss 任一）
 * - NEXT_PUBLIC_UPLOAD_MODE=oss → 切换到 useOssUpload（预签名 PUT 直传，不向浏览器暴露 STS 凭证）
 * - 指定 endpoint → 强制 multipart 走该后端端点（如 /api/asset/models/files），不走 OSS 直传
 *
 * 无状态的单文件上传 uploadFile：进度与取消由调用方传入，适合批量上传时逐个显示进度。
 *
 * 文件类型支持：
 * - 图片：默认 Canvas 压缩（webp/jpeg）+ 获取尺寸；compress: false 时上传原图
 * - 非图片：原文件直传，不压缩
 *
 * @example
 * ```tsx
 * const { upload, uploading, progress } = useFileUpload({ maxWidth: 1920, quality: 0.8 })
 * const result = await upload(file)
 * // result.url — 后端返回的可访问 URL（含域名前缀）
 * ```
 */

"use client"

import type { AxiosProgressEvent } from "axios"
import { useCallback, useRef, useState } from "react"
import { buildApiUrl } from "@/lib/api/config"
import { backendApi } from "@/lib/api/rest/backend-client"
import { useOssUpload } from "./use-oss-upload"

// ─── 类型定义 ───────────────────────────────────────────────────────────────

export type FileStoragePurpose = "MASTER" | "PUBLIC_ASSET"

export interface FileUploadOptions {
  /** 服务端存储用途；默认 MASTER，禁止直接指定存储配置 ID */
  storagePurpose?: FileStoragePurpose
  /**
   * 专用后端上传端点（multipart，字段名 file）。指定时强制走该端点并跳过
   * NEXT_PUBLIC_UPLOAD_MODE=oss 的预签名直传，保证服务端校验；未指定时行为不变
   */
  endpoint?: string
  /** 图片最大宽度（px），超过则等比缩放，默认 1920 */
  maxWidth?: number
  /** 图片最大高度（px），超过则等比缩放，默认 1920 */
  maxHeight?: number
  /** 图片压缩质量 0-1，默认 0.8 */
  quality?: number
  /** 图片输出格式，默认 image/jpeg */
  outputFormat?: "image/webp" | "image/jpeg" | "image/png"
  /** 跳过图片压缩的文件大小阈值（字节），小于此值不压缩，默认 100KB */
  skipCompressBelow?: number
  /** 是否压缩图片，默认 true；需要原图的场景（如演示导入、素材原片）传 false */
  compress?: boolean
}

export interface UploadResult {
  /** 文件记录 ID，提交业务请求时必须使用该值 */
  fileId: number
  /** 上传后的访问 URL；专用端点不提供直链时为空串 */
  url: string
  /** 文件名 */
  name: string
  /** 文件大小（压缩后） */
  size: number
  /** 图片宽度（仅图片文件） */
  width?: number
  /** 图片高度（仅图片文件） */
  height?: number
  /** 后端存储 key（用于后续删除） */
  key?: string
  /** 专用端点返回的文件格式（如 GLB） */
  format?: string
  /** 专用端点返回的内容哈希 */
  contentHash?: string
}

/** 专用上传端点的返回结构：fileId 必有，其余字段按端点可选。 */
interface EndpointUploadResponse {
  fileId: number
  url?: string
  key?: string
  fileName?: string
  originalName?: string
  fileSize?: number
  size?: number
  format?: string
  contentHash?: string | null
}

/** 后端 FileController.upload 返回的 StoredFile。 */
interface StoredFile {
  fileId: number
  key: string
  url: string
  originalName: string
  mimeType: string | null
  size: number
  contentHash: string | null
  uploaderId: number | null
}

// ─── 图像压缩 ───────────────────────────────────────────────────────────────

/**
 * 客户端图像压缩——Canvas 缩放 + 质量压缩
 *
 * <p>非图片或小文件直接返回原文件，不做压缩。
 */
export async function compressImage(
  file: File,
  options: Pick<
    FileUploadOptions,
    "maxWidth" | "maxHeight" | "quality" | "outputFormat" | "skipCompressBelow"
  >
): Promise<File> {
  const {
    maxWidth = 1920,
    maxHeight = 1920,
    quality = 0.9,
    outputFormat,
    skipCompressBelow = 100 * 1024
  } = options

  // 非图片或小文件跳过压缩
  if (!file.type.startsWith("image/") || file.size < skipCompressBelow) {
    return file
  }

  // GIF/SVG 不压缩
  if (file.type === "image/gif" || file.type === "image/svg+xml") {
    return file
  }

  const bitmap = await createImageBitmap(file)
  let { width, height } = bitmap

  // 等比缩放
  if (width > maxWidth || height > maxHeight) {
    const ratio = Math.min(maxWidth / width, maxHeight / height)
    width = Math.round(width * ratio)
    height = Math.round(height * ratio)
  }

  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext("2d")
  if (!ctx) return file
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const format = outputFormat ?? "image/jpeg"
  const blob = await canvas.convertToBlob({ type: format, quality })

  // 压缩后比原文件大则返回原文件
  if (blob.size >= file.size) return file

  const ext = format === "image/webp" ? ".webp" : format === "image/png" ? ".png" : ".jpg"
  const name = file.name.replace(/\.[^.]+$/, ext)
  return new File([blob], name, { type: format })
}

// ─── 单文件上传（无状态） ────────────────────────────────────────────────────

/** 单次上传的进度回调与取消信号：每个文件各自一份，可同时上传多个文件 */
export interface UploadFileHelpers {
  /** 上传进度 0～100 */
  onProgress?: (percent: number) => void
  signal?: AbortSignal
}

/**
 * 上传一个文件（图片自动压缩）：默认 POST /system/files/upload，指定 endpoint 时 POST 该端点（multipart/form-data）。
 * 不持有状态，进度与取消由调用方传入，适合批量上传时逐个显示进度；useFileUpload 也经它上传。
 * 不走 NEXT_PUBLIC_UPLOAD_MODE=oss 的预签名直传。
 */
export async function uploadFile(
  file: File,
  options: FileUploadOptions = {},
  { onProgress, signal }: UploadFileHelpers = {}
): Promise<UploadResult> {
  const {
    storagePurpose = "MASTER",
    endpoint,
    maxWidth = 1920,
    maxHeight = 1920,
    quality = 0.9,
    outputFormat,
    skipCompressBelow = 100 * 1024,
    compress = true
  } = options

  // 1. 图片压缩（非图片自动跳过；compress 为 false 时上传原图）
  const compressed = compress
    ? await compressImage(file, { maxWidth, maxHeight, quality, outputFormat, skipCompressBelow })
    : file

  // 2. 获取图片尺寸（仅图片文件）
  let width: number | undefined
  let height: number | undefined
  if (compressed.type.startsWith("image/")) {
    const bitmap = await createImageBitmap(compressed)
    width = bitmap.width
    height = bitmap.height
    bitmap.close()
  }

  // 3. 上传
  const form = new FormData()
  form.append("file", compressed)
  const onUploadProgress = (e: AxiosProgressEvent) => {
    if (e.total) onProgress?.(Math.round((e.loaded / e.total) * 100))
  }
  // 让 axios 自动设置 multipart boundary
  const headers = { "Content-Type": undefined as unknown as string }
  let storedFile: EndpointUploadResponse
  if (endpoint) {
    storedFile = await backendApi.post<EndpointUploadResponse>(buildApiUrl(endpoint), form, {
      headers,
      signal,
      onUploadProgress
    })
  } else {
    const vo = await backendApi.post<StoredFile>("/system/files/upload", form, {
      params: { storagePurpose },
      headers,
      signal,
      onUploadProgress
    })
    storedFile = { fileId: vo.fileId, url: vo.url, key: vo.key }
  }

  onProgress?.(100)
  return {
    fileId: storedFile.fileId,
    url: storedFile.url ?? "",
    key: storedFile.key,
    name: storedFile.fileName ?? storedFile.originalName ?? compressed.name,
    size: storedFile.fileSize ?? storedFile.size ?? compressed.size,
    width,
    height,
    ...(storedFile.format ? { format: storedFile.format } : {}),
    ...(storedFile.contentHash ? { contentHash: storedFile.contentHash } : {})
  }
}

// ─── Hook 实现 ──────────────────────────────────────────────────────────────

export function useFileUpload(options: FileUploadOptions = {}) {
  const {
    storagePurpose = "MASTER",
    endpoint,
    maxWidth = 1920,
    maxHeight = 1920,
    quality = 0.9,
    outputFormat,
    skipCompressBelow = 100 * 1024,
    compress = true
  } = options

  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const abortRef = useRef<AbortController | null>(null)

  /** 上传单个文件（图片自动压缩），进度写入 hook 状态 */
  const upload = useCallback(
    async (file: File): Promise<UploadResult> => {
      setUploading(true)
      setProgress(0)
      abortRef.current = new AbortController()
      const { signal } = abortRef.current

      try {
        return await uploadFile(
          file,
          {
            storagePurpose,
            endpoint,
            maxWidth,
            maxHeight,
            quality,
            outputFormat,
            skipCompressBelow,
            compress
          },
          { onProgress: setProgress, signal }
        )
      } finally {
        setUploading(false)
        abortRef.current = null
      }
    },
    [
      storagePurpose,
      endpoint,
      maxWidth,
      maxHeight,
      quality,
      outputFormat,
      skipCompressBelow,
      compress
    ]
  )

  /** 批量上传 */
  const uploadMultiple = useCallback(
    async (files: File[]): Promise<UploadResult[]> => {
      const results: UploadResult[] = []
      for (const file of files) {
        results.push(await upload(file))
      }
      return results
    },
    [upload]
  )

  /** 取消上传 */
  const cancel = useCallback(() => {
    abortRef.current?.abort()
    setUploading(false)
    setProgress(0)
  }, [])

  // ─── env 切链路：NEXT_PUBLIC_UPLOAD_MODE=oss 时委托给 useOssUpload（预签名 PUT） ───
  // hook 顺序固定：始终调用 useOssUpload，不依赖 env 开关条件
  const ossHook = useOssUpload({
    storagePurpose,
    maxWidth,
    maxHeight,
    quality,
    outputFormat,
    skipCompressBelow
  })
  const useOssMode = !endpoint && process.env.NEXT_PUBLIC_UPLOAD_MODE === "oss"

  if (useOssMode) {
    const ossUploadMultiple = async (files: File[]): Promise<UploadResult[]> => {
      const results: UploadResult[] = []
      for (const f of files) results.push(await ossHook.upload(f))
      return results
    }
    return {
      upload: ossHook.upload,
      uploadMultiple: ossUploadMultiple,
      cancel: ossHook.cancel,
      uploading: ossHook.uploading,
      progress: ossHook.progress
    }
  }

  return { upload, uploadMultiple, cancel, uploading, progress }
}
