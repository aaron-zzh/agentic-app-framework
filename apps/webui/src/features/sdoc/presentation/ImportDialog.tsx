/**
 * 导入模块 sdoc.presentation-import（导入插件，浮层）：收到命令 presentation.import 时打开导入对话框。
 * 只负责上传与编排，与格式无关：
 * 1. 选文件（拖入、点击或粘贴，sense.file-upload）：按导入插件文档的 readers 接受 PDF、图片或 Markdown，一次只导入一种格式；
 *    选中即逐个上传为平台文件（uploadFile，每个文件一行进度），失败可重试；
 * 2. 全部上传完成后点「生成演示」：按格式取读取器读本地文件 → assembleDeck 组装 → 新建为本人私有文档（createSdocDocs，来源 IMPORT）；
 *    PDF 与图片在本地素材库留一份副本作渲染来源；完成后焦点画板以分页视图打开新演示。
 * 舞台比例（标准或跟随原文件）只对 PDF 与图片有效；Markdown 用标准 16:9。
 * 后端解析接入后，第 2 步改为调用后端（传平台文件 ID），上传与保存不变。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import { uploadFile } from "@/lib/hooks/use-file-upload"
import { cn } from "@/lib/utils"
import { importRecords } from "../data/import-records"
import { newUuidV7 } from "../data/imported-docs"
import { PRESENTATION_UIDS, type StageRatio } from "../data/presentation"
import { useCreateSdocDocs, useSdocDoc } from "../data/queries"
import { localCopyId } from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { type FileError, FileUpload, formatBytes } from "../sense-ui/widgets/file-upload"
import { useOpenDoc } from "../workspace/use-open-doc"
import { assembleDeck, type UploadedFile } from "./assemble"
import { DECK_READERS, readerFor } from "./readers"
import { DECK_MAX_PAGES, type DeckFormat } from "./readers/types"

/** 舞台比例选项 */
const RATIO_OPTIONS: { value: StageRatio; label: string; hint: string }[] = [
  {
    value: "standard",
    label: "标准",
    hint: "16:9 或 9:16，录成标准视频；PDF 浏览时按原页比例，录制时留深色边"
  },
  { value: "pdf", label: "跟随原文件", hint: "录出的视频与 PDF 第一页或第一张图同比例" }
]

const ALL_FORMATS = Object.keys(DECK_READERS) as DeckFormat[]

/** 导入插件文档中启用的格式；读不到时启用全部已实现的读取器 */
function formatsOf(content: unknown): DeckFormat[] {
  const readers = (content as { readers?: unknown } | undefined)?.readers
  if (!Array.isArray(readers)) return ALL_FORMATS
  return readers.filter((key): key is DeckFormat => ALL_FORMATS.includes(key as DeckFormat))
}

type Phase = { kind: "idle" } | { kind: "generating"; done: number; total: number }

export function ImportDialog() {
  const { commands, assets } = useSdocRuntime()
  const { mutateAsync: createDocs } = useCreateSdocDocs()
  const openDoc = useOpenDoc()
  const { data: plugin } = useSdocDoc(PRESENTATION_UIDS.pluginImport)
  const formats = useMemo(() => formatsOf(plugin?.content), [plugin?.content])
  const accept = useMemo(() => formats.flatMap((format) => DECK_READERS[format].accept), [formats])

  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<Phase>({ kind: "idle" })
  const [ratio, setRatio] = useState<StageRatio>("standard")
  /** 每次打开对话框换一个上传队列 */
  const [session, setSession] = useState(0)
  const [doneFiles, setDoneFiles] = useState<File[]>([])
  const [pending, setPending] = useState(0)
  /** 已上传的平台文件与已加入队列的文件格式 */
  const uploaded = useRef(new Map<File, UploadedFile>())
  const queued = useRef(new Map<File, DeckFormat>())
  const abortRef = useRef<AbortController | null>(null)

  const reset = useCallback(() => {
    uploaded.current.clear()
    queued.current.clear()
    setDoneFiles([])
    setPending(0)
    setSession((n) => n + 1)
  }, [])

  useEffect(
    () =>
      commands.subscribe(({ type }) => {
        if (type === "presentation.import") {
          reset()
          setOpen(true)
        }
      }),
    [commands, reset]
  )

  // 卸载时停止进行中的生成
  useEffect(() => () => abortRef.current?.abort(), [])

  const generating = phase.kind === "generating"
  const format = doneFiles[0] ? readerFor(doneFiles[0], formats)?.format : undefined
  const ratioMatters = !format || format === "pdf" || format === "image"

  // 一次只导入一种格式；PDF 与 Markdown 一次一个
  const validateFile = (file: File): FileError | null => {
    const reader = readerFor(file, formats)
    if (!reader) return { message: "不支持的格式", code: "INVALID_FILE_TYPE" }
    if (file.size > reader.maxBytes) {
      return {
        message: `${reader.label}不能超过 ${formatBytes(reader.maxBytes)}`,
        code: "FILE_TOO_LARGE"
      }
    }
    const kinds = new Set(queued.current.values())
    if (kinds.size > 0 && !kinds.has(reader.format)) {
      return { message: "一次只能导入同一种格式", code: "MIXED_FORMATS" }
    }
    const count = [...queued.current.values()].filter((kind) => kind === reader.format).length
    if (count >= reader.maxFiles) {
      return {
        message:
          reader.maxFiles === 1 ? `一次只能导入一个${reader.label}` : `最多 ${reader.maxFiles} 个`,
        code: "TOO_MANY_FILES"
      }
    }
    queued.current.set(file, reader.format)
    return null
  }

  const onUpload = async (
    file: File,
    helpers: { onProgress: (percent: number) => void; signal: AbortSignal }
  ) => {
    setPending((n) => n + 1)
    try {
      // 原文件不压缩：演示的图片页直接用原图，压缩与派生尺寸以后由后端统一处理
      const result = await uploadFile(file, { storagePurpose: "MASTER", compress: false }, helpers)
      uploaded.current.set(file, { fileId: result.fileId, url: result.url })
    } finally {
      setPending((n) => Math.max(0, n - 1))
    }
  }

  const onFileRemove = (file: File) => {
    uploaded.current.delete(file)
    queued.current.delete(file)
    setDoneFiles((files) => files.filter((item) => item !== file))
  }

  const generate = async () => {
    const files = doneFiles.filter((file) => uploaded.current.has(file))
    const first = files[0]
    const reader = first ? readerFor(first, formats) : null
    if (!reader) return
    const controller = new AbortController()
    abortRef.current = controller
    const startedAt = Date.now()
    const savedIds: string[] = []
    setPhase({ kind: "generating", done: 0, total: 0 })
    try {
      const deck = await reader.read(files, controller.signal, (done, total) =>
        setPhase({ kind: "generating", done, total })
      )
      const pageCount = deck.pages.length + (deck.cover ? 1 : 0)
      const summary =
        reader.format === "image"
          ? `由 ${files.length} 张图片导入`
          : `由 ${first?.name ?? ""} 导入，共 ${pageCount} 页`
      const doc = assembleDeck(deck, uploaded.current, { ratio, summary })
      // PDF 与图片在本地留副本作渲染来源，播放不依赖网络
      if (reader.format !== "markdown") {
        for (const file of files) {
          const stored = uploaded.current.get(file)
          if (stored) savedIds.push(await assets.save(file, localCopyId(String(stored.fileId))))
        }
      }
      if (controller.signal.aborted) throw new DOMException("已取消导入", "AbortError")
      await createDocs({ docs: [doc], source: "IMPORT" })
      importRecords.put({
        id: newUuidV7(),
        docUid: doc.uid,
        format: reader.format,
        files: files.flatMap((file) => {
          const stored = uploaded.current.get(file)
          return stored ? [{ name: file.name, size: file.size, ...stored }] : []
        }),
        pageCount,
        textlessPages: deck.textlessPages,
        warnings: deck.warnings,
        durationMs: Date.now() - startedAt,
        importedAt: new Date().toISOString()
      })
      setOpen(false)
      openDoc(doc.uid)
      toast.success(`已导入「${doc.title}」`, {
        description: deck.warnings.length > 0 ? deck.warnings.join("；") : `共 ${pageCount} 页`
      })
    } catch (error) {
      await assets.remove(savedIds).catch(() => {})
      if (controller.signal.aborted) toast.info("已取消导入")
      else
        toast.error("导入失败", { description: error instanceof Error ? error.message : undefined })
    } finally {
      abortRef.current = null
      setPhase({ kind: "idle" })
    }
  }

  const ready = doneFiles.length > 0 && pending === 0 && !generating

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // 生成进行中不随点击遮罩关闭，需先取消
        if (!generating) setOpen(next)
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>导入</DialogTitle>
          <DialogDescription>
            把 PDF、图片或 Markdown 生成一份演示（最多 {DECK_MAX_PAGES} 页）：PDF
            每页一页；图片一张一页，按文件名排序； Markdown 按二级标题分页。文件先上传，再生成。
          </DialogDescription>
        </DialogHeader>

        {ratioMatters && (
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-xs">舞台比例</p>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="舞台比例">
              {RATIO_OPTIONS.map((option) => (
                // biome-ignore lint/a11y/useSemanticElements: 卡片式单选，原生 radio 无法承载这种内容与样式
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={ratio === option.value}
                  disabled={generating}
                  onClick={() => setRatio(option.value)}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left text-sm transition-colors hover:bg-accent",
                    ratio === option.value && "border-primary bg-primary/5"
                  )}
                >
                  <span className="block font-medium">{option.label}</span>
                  <span className="block text-muted-foreground text-xs">{option.hint}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <FileUpload
          key={session}
          acceptedFileTypes={accept}
          maxFileSize={Math.max(...formats.map((item) => DECK_READERS[item].maxBytes))}
          maxFiles={DECK_MAX_PAGES}
          hint="PDF ≤ 50 MB 一个；图片 ≤ 10 MB，最多 100 张；Markdown ≤ 1 MB 一个"
          validateFile={validateFile}
          onUpload={onUpload}
          onComplete={setDoneFiles}
          onFileRemove={onFileRemove}
          disabled={generating}
          className="max-h-[45vh] overflow-y-auto"
        />

        {generating && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-muted-foreground text-xs">
              <span>生成演示</span>
              <span className="tabular-nums">
                {phase.total > 0 ? `${phase.done} / ${phase.total}` : "读取文件…"}
              </span>
            </div>
            <Progress value={phase.total > 0 ? (phase.done / phase.total) * 100 : 0} />
          </div>
        )}

        <DialogFooter>
          {generating ? (
            <Button variant="outline" onClick={() => abortRef.current?.abort()}>
              取消
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setOpen(false)}>
              关闭
            </Button>
          )}
          <Button disabled={!ready} onClick={() => void generate()}>
            {pending > 0 ? "上传中…" : "生成演示"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
