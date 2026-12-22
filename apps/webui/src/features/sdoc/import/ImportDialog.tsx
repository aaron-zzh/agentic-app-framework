/**
 * 导入模块 sdoc.presentation-import（导入插件 p-import，浮层）：收到命令 doc.import { target? } 时打开导入窗口。
 * 解析与组装都在后端（submitSdocImport 异步任务），前端只负责选文件、上传与提交：
 * - 模式：target（uid 或短码）或焦点画板的文档为非内置、未进垃圾箱、类型含「演示」或「文档」时追加到该文档，
 *   否则新建（默认类型：全是 Markdown → 文档，否则 → 演示；可在窗口里切换）。本人所有由后端校验，不满足时提交失败并说明；
 * - 上段选文件（拖入、点击、粘贴，sense.file-upload，可多选、可混合格式），选中即逐个上传为平台文件（每行进度，失败可重试）；
 *   合并顺序默认按文件名自然排序，可上下移动；新建时可改标题、选舞台比例；全部上传完点「导入」提交（每次新幂等键）；
 * - 下段列出本人最近的任务（ImportJobList，含讲稿、配音、数字人任务）；关闭窗口不影响任务，再打开恢复列表。
 * - 新建演示时选串联模式（AAF-144 #14419，见 import-chain.ts）：「逐步审核」（默认）导入后只生成大纲；「一键生成」生成大纲（自动确认）
 *   并起草讲稿，无风险的页自动通过；两种模式都在配音、数字人（扣积分）前停在审核台。追加时不串联。
 * - 新建演示时填「课程设定」（AAF-144 #14414：受众、单页时长、风格、生成数字人（默认关闭）与讲解数字人、其他要求），提交为 course，后端写入内容根 data.course；
 *   讲稿、配音、数字人任务从中读取。追加时不填，沿用目标演示已有的设定。
 * 任务事件 sdoc.job.* 在本模块常驻订阅（useSdocJobEvents），成功时失效目标文档，追加的画板自动刷新。
 * 上限：一次至多 20 个文件；PDF ≤ 50 MB、图片 ≤ 10 MB、Markdown ≤ 1 MB。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ArrowDown, ArrowUp } from "lucide-react"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Separator } from "@/components/ui/separator"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { uploadFile } from "@/lib/hooks/use-file-upload"
import type { SdocDocSummary } from "../data/fixtures"
import { PRESENTATION_UIDS } from "../data/presentation"
import {
  useSdocDoc,
  useSdocDocSummary,
  useSdocJobEvents,
  useSubmitSdocImport
} from "../data/queries"
import {
  type CourseForm,
  CourseSettingsFields,
  courseInputOf,
  EMPTY_COURSE
} from "../presentation/CourseSettingsFields"
import { useCurrentPageStore } from "../presentation/current-page-store"
import { useDigitalHumanChoice } from "../presentation/use-digital-human-choice"
import { pluginContentSchema } from "../runtime/content-schemas"
import { isOfType, SDOC_TYPE_CODES } from "../runtime/doc-types"
import type { SdocImportRatio, SdocImportRequest } from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { type FileError, FileUpload } from "../sense-ui/widgets/file-upload"
import { useFocusedDoc } from "../workspace/use-focused-doc"
import { useOpenDoc } from "../workspace/use-open-doc"
import { ImportJobList } from "./ImportJobList"
import {
  IMPORT_CHAIN_MODES,
  type ImportChainMode,
  importChainOf,
  isImportChainMode
} from "./import-chain"
import {
  acceptOf,
  baseNameOf,
  compareFileNames,
  IMPORT_FORMAT_RULES,
  IMPORT_FORMATS,
  IMPORT_MAX_FILES,
  type ImportFormat,
  importFileError,
  importFormatOf
} from "./import-files"

/** 新建的类型：业务类型名与类型短码 */
type NewType = "演示" | "文档"

const NEW_TYPE_CODES: Record<NewType, string> = {
  演示: SDOC_TYPE_CODES.presentation,
  文档: SDOC_TYPE_CODES.doc
}

/** 舞台比例选项 */
const RATIO_OPTIONS: { value: SdocImportRatio; label: string; hint: string }[] = [
  {
    value: "standard",
    label: "标准",
    hint: "16:9 或 9:16，录成标准视频；PDF 浏览时按原页比例，录制时留深色边"
  },
  { value: "pdf", label: "跟随原文件", hint: "录出的视频与 PDF 第一页或第一张图同比例" }
]

/** 导入模式：追加到已有文档，或新建（reason 为不能追加的原因） */
type ImportMode =
  | { kind: "pending" }
  | { kind: "append"; doc: SdocDocSummary; typeCode: string }
  | { kind: "new"; reason?: string }

/** 追加目标的类型短码：演示优先于文档；不能追加时为 null */
function appendTypeOf(doc: SdocDocSummary): string | null {
  if (isOfType(doc, SDOC_TYPE_CODES.presentation)) return SDOC_TYPE_CODES.presentation
  if (isOfType(doc, SDOC_TYPE_CODES.doc)) return SDOC_TYPE_CODES.doc
  return null
}

/** 由目标文档决定模式；本人所有、内置、垃圾箱以后端返回为准（owned），提交时后端仍会再校验 */
function modeOf(
  targetRef: string | null,
  doc: SdocDocSummary | null | undefined,
  loading: boolean
): ImportMode {
  if (!targetRef) return { kind: "new" }
  if (loading) return { kind: "pending" }
  if (!doc) return { kind: "new" }
  const typeCode = appendTypeOf(doc)
  if (doc.builtin) return { kind: "new", reason: `《${doc.title}》是内置文档，不能追加` }
  if (doc.trashed) return { kind: "new", reason: `《${doc.title}》在垃圾箱中，不能追加` }
  if (!doc.owned) return { kind: "new", reason: `《${doc.title}》不是你的文档，不能追加` }
  if (!typeCode) return { kind: "new", reason: `《${doc.title}》的类型不能导入` }
  return { kind: "append", doc, typeCode }
}

/** 导入插件为某类型开放的格式；插件读不到或未声明该类型时开放全部格式 */
function formatsFor(pluginContent: unknown, typeCode: string): ImportFormat[] {
  const parsed = pluginContentSchema.safeParse(pluginContent)
  const importer = parsed.success
    ? parsed.data.importers?.find((item) => item.type === typeCode)
    : undefined
  return importer
    ? IMPORT_FORMATS.filter((format) => importer.formats.includes(format))
    : [...IMPORT_FORMATS]
}

/** 按合并顺序整理已上传的文件：保留已有顺序，新文件按文件名自然排序；未手动调过顺序时整体自然排序 */
function mergeOrder(current: File[], done: File[], manual: boolean): File[] {
  if (!manual) return [...done].sort(compareFileNames)
  const kept = current.filter((file) => done.includes(file))
  const added = done.filter((file) => !current.includes(file)).sort(compareFileNames)
  return [...kept, ...added]
}

export function ImportDialog() {
  const { commands } = useSdocRuntime()
  const openDoc = useOpenDoc()
  const { docUid: focusedUid } = useFocusedDoc()
  const submit = useSubmitSdocImport()
  const { data: plugin } = useSdocDoc(PRESENTATION_UIDS.pluginImport)
  useSdocJobEvents()

  const [open, setOpen] = useState(false)
  /** 打开时确定的追加候选：命令的 target，否则焦点画板的文档 */
  const [targetRef, setTargetRef] = useState<string | null>(null)
  /** 每次打开或提交后换一个上传队列 */
  const [session, setSession] = useState(0)
  /** 已上传的文件，按合并顺序 */
  const [order, setOrder] = useState<File[]>([])
  const [manualOrder, setManualOrder] = useState(false)
  const [pending, setPending] = useState(0)
  const [title, setTitle] = useState("")
  const [ratio, setRatio] = useState<SdocImportRatio>("standard")
  /** 用户在窗口里选的新建类型；未选时按文件格式定 */
  const [pickedType, setPickedType] = useState<NewType | null>(null)
  /** 新建演示导入后的串联模式（#14419）：逐步审核（默认）或一键生成 */
  const [chainMode, setChainMode] = useState<ImportChainMode>("review")
  const digitalHuman = useDigitalHumanChoice()
  /** 新建演示的课程设定 */
  const [course, setCourse] = useState<CourseForm>(EMPTY_COURSE)
  /** 已上传的平台文件 ID */
  const uploaded = useRef(new Map<File, string>())
  const latestFocused = useRef(focusedUid)
  latestFocused.current = focusedUid

  const { data: targetDoc, isPending: targetLoading } = useSdocDocSummary(targetRef)
  const mode = modeOf(targetRef, targetDoc, targetRef !== null && targetLoading)
  // 演示的当前页（分页视图记下），追加时插在它之后
  const currentPage = useCurrentPageStore((s) =>
    mode.kind === "append" ? s.pages[mode.doc.uid] : undefined
  )

  const reset = useCallback(() => {
    uploaded.current.clear()
    setOrder([])
    setManualOrder(false)
    setPending(0)
    setTitle("")
    setPickedType(null)
    setChainMode("review")
    setCourse(EMPTY_COURSE)
    setSession((n) => n + 1)
  }, [])

  useEffect(
    () =>
      commands.subscribe(({ type, payload }) => {
        if (type !== "doc.import") return
        const target = payload?.target
        reset()
        setTargetRef(typeof target === "string" && target ? target : latestFocused.current)
        setOpen(true)
      }),
    [commands, reset]
  )

  const formatsOf = (files: File[]) => files.flatMap((file) => importFormatOf(file) ?? [])
  const defaultType: NewType =
    order.length > 0 && formatsOf(order).every((format) => format === "markdown") ? "文档" : "演示"
  const newType = pickedType ?? defaultType
  const typeCode = mode.kind === "append" ? mode.typeCode : NEW_TYPE_CODES[newType]
  const formats = useMemo(() => formatsFor(plugin?.content, typeCode), [plugin?.content, typeCode])
  const ratioMatters =
    mode.kind === "new" &&
    newType === "演示" &&
    formatsOf(order).some((format) => format === "pdf" || format === "image")
  const defaultTitle = order[0] ? baseNameOf(order[0].name) : "导入"
  // 课程设定与串联模式只在新建演示时选择；追加时沿用目标演示已有的设定、不串联（#14419）
  const courseAvailable = mode.kind === "new" && newType === "演示"
  const chainAvailable = courseAvailable

  const validateFile = (file: File): FileError | null => {
    const message = importFileError(file, formats)
    return message ? { message, code: "INVALID_FILE" } : null
  }

  const onUpload = async (
    file: File,
    helpers: { onProgress: (percent: number) => void; signal: AbortSignal }
  ) => {
    setPending((n) => n + 1)
    try {
      // 原文件不压缩：导入以原文件解析与渲染
      const result = await uploadFile(file, { storagePurpose: "MASTER", compress: false }, helpers)
      uploaded.current.set(file, String(result.fileId))
    } finally {
      setPending((n) => Math.max(0, n - 1))
    }
  }

  const onComplete = (done: File[]) => {
    setOrder((current) =>
      mergeOrder(
        current,
        done.filter((file) => uploaded.current.has(file)),
        manualOrder
      )
    )
  }

  const onFileRemove = (file: File) => {
    uploaded.current.delete(file)
    setOrder((files) => files.filter((item) => item !== file))
  }

  const move = (index: number, offset: -1 | 1) => {
    setManualOrder(true)
    setOrder((files) => {
      const next = [...files]
      const target = index + offset
      const a = next[index]
      const b = next[target]
      if (!a || !b) return files
      next[index] = b
      next[target] = a
      return next
    })
  }

  const startImport = () => {
    const fileIds = order.flatMap((file) => uploaded.current.get(file) ?? [])
    if (fileIds.length === 0 || mode.kind === "pending") return
    const chainFields: Pick<SdocImportRequest, "next" | "autoApprove"> = chainAvailable
      ? importChainOf(chainMode)
      : {}
    const request: SdocImportRequest =
      mode.kind === "append"
        ? {
            target: mode.doc.uid,
            fileIds,
            // 演示插在当前页之后（position 为「插在第几页之后」）；没翻过页或普通文档为空，后端追加到末尾
            position:
              mode.typeCode === "t-presentation" && currentPage !== undefined
                ? currentPage + 1
                : undefined,
            idempotencyKey: crypto.randomUUID()
          }
        : {
            typeName: newType,
            fileIds,
            title: title.trim() || undefined,
            ratio: ratioMatters ? ratio : undefined,
            course: courseAvailable ? courseInputOf(course, digitalHuman.id) : undefined,
            ...chainFields,
            idempotencyKey: crypto.randomUUID()
          }
    submit.mutate(request, {
      onSuccess: () => {
        toast.success("已提交导入", { description: "可关闭窗口，任务在后台继续" })
        reset()
      },
      onError: (error) => toast.error("提交导入失败", { description: error.message })
    })
  }

  const ready = order.length > 0 && pending === 0 && mode.kind !== "pending" && !submit.isPending

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>导入</DialogTitle>
          <DialogDescription>
            {mode.kind === "pending" && "读取目标文档…"}
            {mode.kind === "append" && `追加到《${mode.doc.title}》`}
            {mode.kind === "new" && `新建${newType}${mode.reason ? `（${mode.reason}）` : ""}`}
          </DialogDescription>
        </DialogHeader>

        {mode.kind === "new" && (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-muted-foreground text-xs">类型</span>
              <ToggleGroup
                value={[newType]}
                onValueChange={(values: string[]) => {
                  const next = values.find((item) => item !== newType) ?? values.at(-1)
                  if (next === "演示" || next === "文档") setPickedType(next)
                }}
                variant="outline"
                size="sm"
              >
                <ToggleGroupItem value="演示">演示</ToggleGroupItem>
                <ToggleGroupItem value="文档">文档</ToggleGroupItem>
              </ToggleGroup>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`sdoc-import-title-${session}`} className="text-xs">
                标题
              </Label>
              <Input
                id={`sdoc-import-title-${session}`}
                value={title}
                placeholder={defaultTitle}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            {ratioMatters && (
              <div className="space-y-1.5">
                <span className="text-muted-foreground text-xs">舞台比例</span>
                <ToggleGroup
                  value={[ratio]}
                  onValueChange={(values: string[]) => {
                    const next = values.find((item) => item !== ratio) ?? values.at(-1)
                    if (next === "standard" || next === "pdf") setRatio(next)
                  }}
                  variant="outline"
                  size="sm"
                >
                  {RATIO_OPTIONS.map((option) => (
                    <ToggleGroupItem key={option.value} value={option.value} title={option.hint}>
                      {option.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <p className="text-muted-foreground text-xs">
                  {RATIO_OPTIONS.find((option) => option.value === ratio)?.hint}
                </p>
              </div>
            )}
          </div>
        )}

        {courseAvailable && (
          <div className="space-y-2">
            <span className="text-muted-foreground text-xs">课程设定</span>
            <CourseSettingsFields
              idPrefix={`sdoc-import-${session}`}
              value={course}
              onChange={setCourse}
              digitalHuman={digitalHuman}
            />
          </div>
        )}

        {chainAvailable && (
          <div className="space-y-1.5">
            <span className="text-muted-foreground text-xs">导入后</span>
            <RadioGroup
              value={chainMode}
              onValueChange={(value) => {
                if (isImportChainMode(value)) setChainMode(value)
              }}
              aria-label="导入后"
              className="flex flex-wrap items-center gap-x-4 gap-y-2"
            >
              {IMPORT_CHAIN_MODES.map((option) => {
                const id = `sdoc-import-chain-${session}-${option.value}`
                return (
                  <div key={option.value} className="flex items-center gap-1.5">
                    <RadioGroupItem value={option.value} id={id} />
                    <Label htmlFor={id} className="font-normal text-sm">
                      {option.label}
                      {option.value === "review" ? "（默认）" : ""}
                    </Label>
                  </div>
                )
              })}
            </RadioGroup>
            <p className="text-muted-foreground text-xs">
              {IMPORT_CHAIN_MODES.find((option) => option.value === chainMode)?.hint}
            </p>
          </div>
        )}

        <FileUpload
          key={session}
          acceptedFileTypes={acceptOf(formats)}
          maxFileSize={Math.max(...formats.map((format) => IMPORT_FORMAT_RULES[format].maxBytes))}
          maxFiles={IMPORT_MAX_FILES}
          hint={`一次至多 ${IMPORT_MAX_FILES} 个：PDF ≤ 50 MB；图片 ≤ 10 MB；Markdown ≤ 1 MB`}
          validateFile={validateFile}
          onUpload={onUpload}
          onComplete={onComplete}
          onFileRemove={onFileRemove}
          disabled={submit.isPending}
          className="max-h-[30vh] overflow-y-auto"
        />

        {order.length > 1 && (
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-xs">合并顺序</p>
            <ol className="space-y-1">
              {order.map((file, index) => (
                <li
                  key={`${file.name}-${file.size}-${file.lastModified}`}
                  className="flex items-center gap-2 text-sm"
                >
                  <span className="w-5 text-right text-muted-foreground text-xs tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate" title={file.name}>
                    {file.name}
                  </span>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="上移"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="下移"
                    disabled={index === order.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown />
                  </Button>
                </li>
              ))}
            </ol>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            关闭
          </Button>
          <Button disabled={!ready} onClick={startImport}>
            {pending > 0 ? "上传中…" : submit.isPending ? "提交中…" : "导入"}
          </Button>
        </DialogFooter>

        <Separator />

        <div className="space-y-1.5">
          <p className="text-muted-foreground text-xs">任务</p>
          <ImportJobList
            enabled={open}
            onOpenDoc={(uid) => {
              setOpen(false)
              openDoc(uid)
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
