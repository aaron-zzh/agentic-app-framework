/**
 * 文件上传 sense.file-upload（移植自 Kokonut UI File Upload，MIT，作者 @dorianbaffier）：
 * 拖入、点击选择或粘贴文件，逐个上传，每个文件一行，行底的分隔线即进度条；失败可重试，可取消或移除。
 * - 只管队列与界面：真正的上传由使用方的 onUpload(file, { onProgress, signal }) 完成，最多同时 3 个；
 * - 选文件时按类型、大小与个数校验，不合格的行直接标红，不上传；
 * - 队列里没有排队与上传中的文件时回调 onComplete（已上传的文件，按列表顺序）；
 * - 拖着文件经过窗口任何位置时，拖放区都会亮起；落在拖放区外不会让浏览器打开文件。
 * 进度来自浏览器上传请求的进度事件，不是分片上传。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { RotateCw, Upload, X } from "lucide-react"
import {
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState
} from "react"
import { cn } from "../core/cn"

export interface FileError {
  message: string
  code: string
}

export interface UploadHelpers {
  /** 上报进度 0～100 */
  onProgress: (percent: number) => void
  /** 行被移除或组件卸载时中止 */
  signal: AbortSignal
}

export interface FileUploadProps {
  /** 上传一个文件：resolve 标记完成，reject 显示错误与重试 */
  onUpload: (file: File, helpers: UploadHelpers) => Promise<void>
  onUploadSuccess?: (file: File) => void
  /** 校验失败与上传失败时回调 */
  onUploadError?: (error: FileError, file: File) => void
  /** 队列空闲时回调已上传的文件 */
  onComplete?: (files: File[]) => void
  /** 行被移除（上传中的会被取消） */
  onFileRemove?: (file: File) => void
  /** MIME 类型（image/png）、通配（image/*）或扩展名（.pdf） */
  acceptedFileTypes?: string[]
  /** 单个文件的最大字节数，默认 5 MB */
  maxFileSize?: number
  /** 是否可选多个，默认 true */
  multiple?: boolean
  /** 列表中最多几个文件，默认 5 */
  maxFiles?: number
  validateFile?: (file: File) => FileError | null
  /** 拖放区下方的说明，不给时按类型、大小与个数生成 */
  hint?: string
  disabled?: boolean
  className?: string
}

type ItemStatus = "queued" | "uploading" | "done" | "error" | "rejected"

interface QueueItem {
  id: string
  file: File
  status: ItemStatus
  progress: number
  error?: FileError
  previewUrl?: string
}

const DEFAULT_MAX_FILE_SIZE = 5 * 1024 * 1024
const CONCURRENCY = 3
const EASE_OUT = [0.23, 1, 0.32, 1] as const
const FILE_SIZES = ["B", "KB", "MB", "GB", "TB"] as const
const NO_ACCEPTED_TYPES: string[] = []

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B"
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), FILE_SIZES.length - 1)
  const value = bytes / 1024 ** i
  return `${value >= 10 || i === 0 ? Math.round(value) : Number(value.toFixed(1))} ${FILE_SIZES[i]}`
}

/** 与 input 的 accept 同规则：精确 MIME、通配与扩展名 */
function matchesAcceptedType(file: File, acceptedType: string): boolean {
  const accepted = acceptedType.trim().toLowerCase()
  if (!accepted) return false
  if (accepted.startsWith(".")) return file.name.toLowerCase().endsWith(accepted)
  const fileType = file.type.toLowerCase()
  if (accepted.endsWith("/*")) return fileType.startsWith(accepted.slice(0, -1))
  return fileType === accepted
}

/** ".pdf" → PDF，"image/*" → 图片，"image/png" → PNG */
function describeAcceptedType(acceptedType: string): string {
  const accepted = acceptedType.trim()
  if (accepted.startsWith(".")) return accepted.slice(1).toUpperCase()
  const [kind = "", subtype = ""] = accepted.split("/")
  if (subtype === "*") return kind === "image" ? "图片" : kind === "video" ? "视频" : kind
  return (subtype.split("+")[0] ?? "").toUpperCase()
}

function describeAcceptedTypes(acceptedTypes: string[]): string {
  const labels = [...new Set(acceptedTypes.map(describeAcceptedType).filter(Boolean))]
  return labels.length ? labels.join("、") : "任意文件"
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".")
  if (dot <= 0 || dot === name.length - 1) return "FILE"
  return name
    .slice(dot + 1)
    .slice(0, 4)
    .toUpperCase()
}

const clampProgress = (value: number) => Math.min(Math.max(value, 0), 100)

const isFileDrag = (e: { dataTransfer: DataTransfer | null }) =>
  Boolean(e.dataTransfer?.types.includes("Files"))

function countDraggedFiles(dataTransfer: DataTransfer): number {
  let count = 0
  for (const item of dataTransfer.items) if (item.kind === "file") count += 1
  return count
}

function statusLine(item: QueueItem): string {
  switch (item.status) {
    case "queued":
      return "等待上传"
    case "uploading":
      return `${Math.round(item.progress)}%`
    case "done":
      return "已上传"
    default:
      return item.error?.message ?? "上传失败"
  }
}

const iconButton =
  "flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"

function FileThumb({ item }: { item: QueueItem }) {
  if (item.previewUrl) {
    return (
      <span
        aria-hidden="true"
        className="size-9 shrink-0 rounded-md bg-center bg-cover bg-muted ring-1 ring-border ring-inset"
        style={{ backgroundImage: `url("${item.previewUrl}")` }}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-muted font-medium font-mono text-[9px] text-muted-foreground tracking-wide"
    >
      {extensionOf(item.file.name)}
    </span>
  )
}

function DoneCheck({ reduceMotion }: { reduceMotion: boolean | null }) {
  return (
    <svg
      aria-hidden="true"
      className="size-4 text-emerald-600 dark:text-emerald-400"
      fill="none"
      viewBox="0 0 16 16"
    >
      <motion.path
        d="M3.5 8.5 6.5 11.5 12.5 4.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        initial={{ pathLength: reduceMotion ? 1 : 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.32, ease: EASE_OUT, delay: 0.05 }}
      />
    </svg>
  )
}

function QueueRow({
  item,
  reduceMotion,
  onRemove,
  onRetry
}: {
  item: QueueItem
  reduceMotion: boolean | null
  onRemove: (id: string) => void
  onRetry: (id: string) => void
}) {
  const failed = item.status === "error" || item.status === "rejected"
  const inFlight = item.status === "uploading" || item.status === "queued"
  const name = item.file.name

  return (
    <motion.li
      className="overflow-hidden"
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{
        height: 0,
        opacity: 0,
        transition: {
          height: { duration: reduceMotion ? 0 : 0.2, ease: EASE_OUT },
          opacity: { duration: 0.12, ease: EASE_OUT }
        }
      }}
      transition={{
        height: reduceMotion ? { duration: 0 } : { type: "spring", duration: 0.35, bounce: 0 },
        opacity: { duration: 0.2, ease: EASE_OUT, delay: reduceMotion ? 0 : 0.05 }
      }}
    >
      <div className="relative flex items-center gap-3 px-1 py-2.5">
        <FileThumb item={item} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-[13px] leading-5">{name}</p>
          <p
            className={cn(
              "truncate text-xs tabular-nums leading-4",
              failed ? "text-destructive" : "text-muted-foreground"
            )}
          >
            <span className="text-muted-foreground">{formatBytes(item.file.size)}</span>
            <span aria-hidden="true" className="px-1 text-muted-foreground/50">
              ·
            </span>
            {statusLine(item)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {item.status === "done" && (
            <span className="flex size-7 items-center justify-center">
              <DoneCheck reduceMotion={reduceMotion} />
            </span>
          )}
          {item.status === "error" && (
            <button
              type="button"
              aria-label={`重试 ${name}`}
              onClick={() => onRetry(item.id)}
              className={cn(iconButton, "w-auto gap-1 px-2 text-xs")}
            >
              <RotateCw aria-hidden="true" className="size-3" />
              重试
            </button>
          )}
          <button
            type="button"
            aria-label={inFlight ? `取消 ${name}` : `移除 ${name}`}
            onClick={() => onRemove(item.id)}
            className={iconButton}
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </div>
        {/* 行底的分隔线兼作进度条 */}
        <div className="absolute inset-x-1 bottom-0 h-px bg-border">
          <div
            role="progressbar"
            aria-label={`上传 ${name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(item.progress)}
            className={cn(
              "h-full origin-left transition-[transform,opacity,background-color] duration-200 ease-linear",
              // 重试时从 0 直接开始，不倒退
              item.progress === 0 && "transition-none",
              item.status === "done" && "bg-emerald-500 opacity-0 delay-300 duration-300 ease-out",
              failed && "bg-destructive",
              inFlight && "bg-foreground"
            )}
            style={{ transform: `scaleX(${item.progress / 100})` }}
          />
        </div>
      </div>
    </motion.li>
  )
}

export function FileUpload({
  onUpload,
  onUploadSuccess,
  onUploadError,
  onComplete,
  onFileRemove,
  acceptedFileTypes = NO_ACCEPTED_TYPES,
  maxFileSize = DEFAULT_MAX_FILE_SIZE,
  multiple = true,
  maxFiles = 5,
  validateFile,
  hint: hintProp,
  disabled = false,
  className
}: FileUploadProps) {
  const [items, setItems] = useState<QueueItem[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [windowDrag, setWindowDrag] = useState(false)
  const [overZone, setOverZone] = useState(0)
  const reduceMotion = useReducedMotion()
  const baseId = useId()
  const hintId = `${baseId}-hint`
  const inputRef = useRef<HTMLInputElement>(null)
  const zoneRef = useRef<HTMLButtonElement>(null)
  const nextIndex = useRef(0)
  const controllers = useRef(new Map<string, AbortController>())
  const previewUrls = useRef(new Map<string, string>())
  const wasBusy = useRef(false)

  // 异步上传代码读最新的回调，不因回调变化重跑副作用
  const latest = useRef({ onUpload, onUploadSuccess, onUploadError, onComplete })
  useEffect(() => {
    latest.current = { onUpload, onUploadSuccess, onUploadError, onComplete }
  })

  const limit = multiple ? Math.max(1, maxFiles) : 1
  const counted = items.filter((item) => item.status !== "rejected").length
  const isFull = counted >= limit
  const blocked = isFull || disabled

  const updateItem = useCallback(
    (id: string, patch: Partial<QueueItem>) =>
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item))),
    []
  )

  const runUpload = useCallback(
    (item: QueueItem) => {
      const controller = new AbortController()
      controllers.current.set(item.id, controller)
      const { signal } = controller
      const onProgress = (percent: number) => {
        if (!signal.aborted) updateItem(item.id, { progress: clampProgress(percent) })
      }
      Promise.resolve()
        .then(() => latest.current.onUpload(item.file, { onProgress, signal }))
        .then(
          () => {
            if (signal.aborted) return
            controllers.current.delete(item.id)
            updateItem(item.id, { status: "done", progress: 100 })
            latest.current.onUploadSuccess?.(item.file)
          },
          (reason: unknown) => {
            if (signal.aborted) return
            controllers.current.delete(item.id)
            const error = {
              message: reason instanceof Error && reason.message ? reason.message : "上传失败",
              code: "UPLOAD_FAILED"
            }
            updateItem(item.id, { status: "error", error })
            latest.current.onUploadError?.(error, item.file)
          }
        )
    },
    [updateItem]
  )

  // 调度：同时最多 CONCURRENCY 个在上传
  useEffect(() => {
    const active = items.filter((item) => item.status === "uploading").length
    const toStart = items
      .filter((item) => item.status === "queued" && !controllers.current.has(item.id))
      .slice(0, Math.max(0, CONCURRENCY - active))
    if (!toStart.length) return
    const started = new Set(toStart.map((item) => item.id))
    setItems((prev) =>
      prev.map((item) =>
        started.has(item.id) ? { ...item, status: "uploading", progress: 0 } : item
      )
    )
    for (const item of toStart) runUpload(item)
  }, [items, runUpload])

  // 队列空闲时回调一次；全部取消清空列表不算完成
  useEffect(() => {
    const busy = items.some((item) => item.status === "queued" || item.status === "uploading")
    if (wasBusy.current && !busy && items.length > 0) {
      latest.current.onComplete?.(
        items.filter((item) => item.status === "done").map((item) => item.file)
      )
    }
    wasBusy.current = busy
  }, [items])

  // 卸载时中止上传、释放预览
  useEffect(() => {
    const ctrl = controllers.current
    const urls = previewUrls.current
    return () => {
      for (const controller of ctrl.values()) controller.abort()
      ctrl.clear()
      for (const url of urls.values()) URL.revokeObjectURL(url)
      urls.clear()
    }
  }, [])

  // 拖着文件经过窗口任何位置都唤醒拖放区；落在区外不让浏览器打开文件
  useEffect(() => {
    let depth = 0
    const onEnter = (e: globalThis.DragEvent) => {
      if (!isFileDrag(e)) return
      depth += 1
      setWindowDrag(true)
    }
    const onLeave = (e: globalThis.DragEvent) => {
      if (!isFileDrag(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setWindowDrag(false)
    }
    const onOver = (e: globalThis.DragEvent) => {
      if (isFileDrag(e)) e.preventDefault()
    }
    const onEnd = (e: globalThis.DragEvent) => {
      if (isFileDrag(e)) e.preventDefault()
      depth = 0
      setWindowDrag(false)
      setOverZone(0)
    }
    window.addEventListener("dragenter", onEnter)
    window.addEventListener("dragleave", onLeave)
    window.addEventListener("dragover", onOver)
    window.addEventListener("drop", onEnd)
    window.addEventListener("dragend", onEnd)
    return () => {
      window.removeEventListener("dragenter", onEnter)
      window.removeEventListener("dragleave", onLeave)
      window.removeEventListener("dragover", onOver)
      window.removeEventListener("drop", onEnd)
      window.removeEventListener("dragend", onEnd)
    }
  }, [])

  const validate = useCallback(
    (file: File): FileError | null => {
      if (
        acceptedFileTypes.length &&
        !acceptedFileTypes.some((type) => matchesAcceptedType(file, type))
      ) {
        return {
          message: `不是 ${describeAcceptedTypes(acceptedFileTypes)}`,
          code: "INVALID_FILE_TYPE"
        }
      }
      if (file.size > maxFileSize) {
        return { message: `超过 ${formatBytes(maxFileSize)}`, code: "FILE_TOO_LARGE" }
      }
      return validateFile?.(file) ?? null
    },
    [acceptedFileTypes, maxFileSize, validateFile]
  )

  const addFiles = useCallback(
    (fileList: FileList | File[] | null) => {
      const files = Array.from(fileList ?? [])
      if (!files.length) return
      const room = Math.max(0, limit - counted)
      const added: QueueItem[] = []
      let accepted = 0
      let skipped = 0
      for (const file of files) {
        const error = validate(file) ?? undefined
        if (!error && accepted >= room) {
          skipped += 1
          continue
        }
        if (!error) accepted += 1
        const id = `${baseId}-${nextIndex.current++}`
        const previewUrl =
          !error && file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined
        if (previewUrl) previewUrls.current.set(id, previewUrl)
        if (error) onUploadError?.(error, file)
        added.push({
          id,
          file,
          status: error ? "rejected" : "queued",
          progress: 0,
          error,
          previewUrl
        })
      }
      setNotice(skipped ? `${skipped} 个文件没有加入，最多 ${limit} 个` : null)
      if (added.length) setItems((prev) => [...prev, ...added])
    },
    [baseId, counted, limit, onUploadError, validate]
  )

  const removeItem = useCallback(
    (id: string) => {
      controllers.current.get(id)?.abort()
      controllers.current.delete(id)
      const url = previewUrls.current.get(id)
      if (url) {
        URL.revokeObjectURL(url)
        previewUrls.current.delete(id)
      }
      const item = items.find((i) => i.id === id)
      setItems((prev) => prev.filter((i) => i.id !== id))
      setNotice(null)
      if (item) onFileRemove?.(item.file)
    },
    [items, onFileRemove]
  )

  // 被点的按钮随行消失，焦点回到拖放区
  const removeAndRefocus = (id: string) => {
    removeItem(id)
    zoneRef.current?.focus({ preventScroll: true })
  }

  const clearAll = () => {
    for (const item of items) removeItem(item.id)
    zoneRef.current?.focus({ preventScroll: true })
  }

  const retryItem = (id: string) =>
    updateItem(id, { status: "queued", progress: 0, error: undefined })

  const openPicker = () => {
    if (!blocked) inputRef.current?.click()
  }

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    addFiles(e.target.files)
    e.target.value = ""
  }

  const handleZoneDrag = (e: DragEvent<HTMLButtonElement>) => {
    if (!isFileDrag(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = blocked ? "none" : "copy"
    setOverZone(Math.max(1, countDraggedFiles(e.dataTransfer)))
  }

  const handleZoneLeave = (e: DragEvent<HTMLButtonElement>) => {
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
    setOverZone(0)
  }

  const handleZoneDrop = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault()
    setOverZone(0)
    setWindowDrag(false)
    if (!blocked) addFiles(e.dataTransfer.files)
  }

  const handlePaste = (e: ClipboardEvent<HTMLButtonElement>) => {
    if (e.clipboardData.files.length) {
      e.preventDefault()
      addFiles(e.clipboardData.files)
    }
  }

  let done = 0
  let failed = 0
  let busy = false
  for (const item of items) {
    if (item.status === "done") done += 1
    else if (item.status === "error" || item.status === "rejected") failed += 1
    else busy = true
  }

  const sizeHint = Number.isFinite(maxFileSize) ? `，单个不超过 ${formatBytes(maxFileSize)}` : ""
  const hint =
    hintProp ??
    `${describeAcceptedTypes(acceptedFileTypes)}${sizeHint}${multiple ? `，最多 ${limit} 个` : ""}`
  const title = isFull
    ? "已达文件数上限"
    : overZone
      ? `松开以加入 ${overZone} 个文件`
      : windowDrag
        ? "拖到这里"
        : "拖入文件，或"
  const armed = windowDrag && !blocked
  const over = overZone > 0 && !blocked

  return (
    <div className={cn("w-full rounded-xl border bg-card p-2", className)}>
      <button
        ref={zoneRef}
        type="button"
        aria-describedby={hintId}
        aria-disabled={blocked || undefined}
        onClick={openPicker}
        onDragEnter={handleZoneDrag}
        onDragLeave={handleZoneLeave}
        onDragOver={handleZoneDrag}
        onDrop={handleZoneDrop}
        onPaste={handlePaste}
        className={cn(
          "group/zone flex w-full flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-6 text-center outline-none transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring/40",
          blocked
            ? "cursor-not-allowed bg-muted/30"
            : "cursor-pointer bg-muted/40 hover:border-foreground/30 hover:bg-muted/60",
          armed && "border-foreground/40 bg-muted/60",
          over && "border-foreground border-solid bg-muted"
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex size-9 items-center justify-center rounded-lg border bg-background shadow-xs transition-colors duration-150",
            armed || over ? "text-foreground" : "text-muted-foreground"
          )}
        >
          <Upload
            className={cn(
              "size-4 transition-[translate] duration-200 ease-out",
              (armed || over) && "motion-safe:-translate-y-0.5"
            )}
          />
        </span>
        <span className="flex flex-col gap-1">
          <span className={cn("font-medium text-sm", blocked && "text-muted-foreground")}>
            {title}
            {!isFull && !overZone && !windowDrag && (
              <span className="underline decoration-muted-foreground/50 underline-offset-[3px] group-hover/zone:decoration-foreground">
                点击选择
              </span>
            )}
          </span>
          <span id={hintId} className="text-muted-foreground text-xs tabular-nums">
            {hint}
          </span>
        </span>
      </button>

      <input
        ref={inputRef}
        type="file"
        tabIndex={-1}
        className="hidden"
        accept={acceptedFileTypes.join(",") || undefined}
        multiple={multiple}
        onChange={handleInputChange}
      />

      {notice && (
        <p role="alert" className="mt-2 px-1 text-destructive text-xs">
          {notice}
        </p>
      )}

      <ul aria-label="文件" className="mt-1 px-1">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <QueueRow
              key={item.id}
              item={item}
              reduceMotion={reduceMotion}
              onRemove={removeAndRefocus}
              onRetry={retryItem}
            />
          ))}
        </AnimatePresence>
      </ul>

      <AnimatePresence initial={false}>
        {items.length > 0 && (
          <motion.div
            className="overflow-hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: EASE_OUT }}
          >
            <div className="flex items-center justify-between px-2 pt-2 pb-0.5">
              <output aria-live="polite" className="text-muted-foreground text-xs tabular-nums">
                已上传 <span className="text-foreground">{done}</span> / {items.length}
                {failed > 0 && <span className="text-destructive"> · {failed} 个失败</span>}
              </output>
              <button
                type="button"
                onClick={clearAll}
                className="-mr-1 rounded-md px-1.5 py-1 text-muted-foreground text-xs outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {busy ? "全部取消" : "清空"}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
