/**
 * Content Studio 品牌/IP 稳定身份与不可变版本管理。
 * @author AaronZZH & Kiro
 */

"use client"

import { useBoolean, useSetState } from "@aaf/hooks"
import { useQueryClient } from "@tanstack/react-query"
import {
  Building2,
  FileClock,
  FileText,
  ImageIcon,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  UserRound
} from "lucide-react"
import { type ChangeEvent, useEffect, useId, useRef, useState } from "react"
import { GlassCard, GlassCardBody, GlowButton, NeonChip, SectionHaze } from "@/components/studio"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import type {
  AigcBrandProfile,
  AigcBrandProfileKind,
  AigcBrandProfileVersion,
  AigcBrandRules
} from "@/lib/api/rest/ai/aigc"
import {
  parseAigcBrandDraft,
  useAigcBrandProfiles,
  useAigcBrandVersions,
  useAigcSnippets,
  useCreateAigcBrandProfile,
  useCreateAigcBrandVersion,
  useDeleteAigcBrandProfile,
  usePublishAigcBrandVersion,
  useStartAigcBrandDrafting,
  useUpdateAigcBrandProfile
} from "@/lib/api/rest/ai/aigc"
import { useTaskDetails } from "@/lib/api/rest/ai/task"
import {
  useMaterializeUploadedImage,
  useMediaByVersionId,
  useMediaList
} from "@/lib/api/rest/media"
import { docKeys, documentApi, useDocList } from "@/lib/api/rest/system/document"
import { useFileUpload } from "@/lib/hooks/use-file-upload"
import { notify } from "@/lib/notification"
import {
  BrandDocumentPreviewDialog,
  type BrandDocumentPreviewTarget
} from "./BrandDocumentPreviewDialog"
import { ProjectDocumentPicker } from "./ProjectDocumentPicker"

const KIND_LABELS: Record<AigcBrandProfileKind, string> = {
  enterprise: "企业品牌",
  sub_brand: "子品牌",
  product_line: "产品线",
  personal_ip: "个人 IP"
}

interface BrandProfileForm {
  [key: string]: unknown
  name: string
  kind: AigcBrandProfileKind
  industry: string
  status: string
}

interface BrandVersionForm {
  [key: string]: unknown
  positioning: string
  audience: string
  toneOfVoice: string
  visualStyle: string
  disclaimer: string
  forbiddenItems: string
  /** 品牌 Logo 的 MediaVersion ID */
  logoMediaVersionId: number | null
  /** 产品服务资料文档 ID；提交时解析为当前版本 ID */
  documentIds: number[]
  /** 默认视觉风格片段 ID，写入 rules.defaultStyleSnippetId */
  defaultStyleSnippetId: number | null
  /** 默认 CTA，写入 rules.defaultCta */
  defaultCta: string
}

/** 风格片段分类值，与片段库约定一致 */
const STYLE_SNIPPET_CATEGORY = "风格"
const NO_SELECTION = "none"
/** 起草任务单次最多引用的资料文档数，与后端约束一致 */
const MAX_DRAFTING_DOCUMENTS = 10

const EMPTY_PROFILE_FORM: BrandProfileForm = {
  name: "",
  kind: "enterprise",
  industry: "",
  status: "active"
}

const EMPTY_VERSION_FORM: BrandVersionForm = {
  positioning: "",
  audience: "",
  toneOfVoice: "",
  visualStyle: "",
  disclaimer: "",
  forbiddenItems: "",
  logoMediaVersionId: null,
  documentIds: [],
  defaultStyleSnippetId: null,
  defaultCta: ""
}

function optional(value: string): string | undefined {
  return value.trim() || undefined
}

/** 以已有版本为底稿生成新版本表单；无访问权的引用文档无法定位到文档，不带入 */
function versionToForm(version: AigcBrandProfileVersion | undefined): BrandVersionForm {
  if (!version) return EMPTY_VERSION_FORM
  const rules = version.rules ?? {}
  return {
    positioning: version.positioning ?? "",
    audience: version.audience ?? "",
    toneOfVoice: version.toneOfVoice ?? "",
    visualStyle: version.visualStyle ?? "",
    disclaimer: version.disclaimer ?? "",
    forbiddenItems: version.forbiddenItems ?? "",
    logoMediaVersionId: version.logoMediaVersionId ?? null,
    documentIds: (version.documents ?? []).flatMap((document) =>
      document.documentId === null ? [] : [document.documentId]
    ),
    defaultStyleSnippetId:
      typeof rules.defaultStyleSnippetId === "number" ? rules.defaultStyleSnippetId : null,
    defaultCta: typeof rules.defaultCta === "string" ? rules.defaultCta : ""
  }
}

function BrandProfileSheet({
  open,
  onOpenChange,
  profile
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  profile: AigcBrandProfile | null
}) {
  const id = useId()
  const { state: form, setState: setForm } = useSetState<BrandProfileForm>(EMPTY_PROFILE_FORM)
  const createProfile = useCreateAigcBrandProfile()
  const updateProfile = useUpdateAigcBrandProfile()
  const isPending = createProfile.isPending || updateProfile.isPending

  useEffect(() => {
    if (!open) return
    setForm(
      profile
        ? {
            name: profile.name,
            kind: profile.kind,
            industry: profile.industry ?? "",
            status: profile.status
          }
        : EMPTY_PROFILE_FORM
    )
  }, [open, profile, setForm])

  function save() {
    if (!form.name.trim()) return
    if (profile) {
      updateProfile.mutate(
        {
          id: profile.id,
          data: {
            name: form.name.trim(),
            kind: form.kind,
            industry: optional(form.industry),
            status: form.status,
            expectedVersion: profile.version
          }
        },
        {
          onSuccess: () => {
            notify.success("品牌身份已更新")
            onOpenChange(false)
          }
        }
      )
      return
    }
    createProfile.mutate(
      {
        name: form.name.trim(),
        kind: form.kind,
        industry: optional(form.industry),
        status: form.status
      },
      {
        onSuccess: () => {
          notify.success("品牌身份已创建，请继续创建并发布资料版本")
          onOpenChange(false)
        }
      }
    )
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{profile ? "编辑品牌 / IP 身份" : "新建品牌 / IP 身份"}</SheetTitle>
          <SheetDescription>
            稳定身份只保存名称、类型和行业；创作规则由不可变版本承载。
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4">
          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-name`} className="font-medium text-sm">
              名称 *
            </label>
            <Input
              id={`${id}-name`}
              value={form.name}
              onChange={(event) => setForm({ name: event.target.value })}
              placeholder="品牌、产品线或个人 IP 名称"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <span className="font-medium text-sm">类型</span>
              <Select
                value={form.kind}
                onValueChange={(value) => value && setForm({ kind: value as AigcBrandProfileKind })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>{KIND_LABELS[form.kind]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {Object.entries(KIND_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-industry`} className="font-medium text-sm">
                行业
              </label>
              <Input
                id={`${id}-industry`}
                value={form.industry}
                onChange={(event) => setForm({ industry: event.target.value })}
                placeholder="例如：餐饮、美妆、教育"
              />
            </div>
          </div>
        </div>
        <SheetFooter className="flex-row justify-end">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button type="button" disabled={!form.name.trim() || isPending} onClick={save}>
            {isPending ? "保存中…" : "保存身份"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function BrandVersionSheet({
  profile,
  onOpenChange
}: {
  profile: AigcBrandProfile | null
  onOpenChange: (open: boolean) => void
}) {
  const id = useId()
  const { state: form, setState: setForm } = useSetState<BrandVersionForm>(EMPTY_VERSION_FORM)
  const { data: versions = [], isLoading } = useAigcBrandVersions(profile?.id ?? null)
  const [previewTarget, setPreviewTarget] = useState<BrandDocumentPreviewTarget | null>(null)
  const createVersion = useCreateAigcBrandVersion()
  const publishVersion = usePublishAigcBrandVersion()
  const queryClient = useQueryClient()
  const resolvingDocuments = useBoolean(false)
  const { data: mediaPage, isLoading: mediaLoading } = useMediaList({
    mediaType: "IMAGE",
    pageNo: 1,
    pageSize: 50
  })
  const { data: logoMedia } = useMediaByVersionId(form.logoMediaVersionId)
  const { data: documentList, isLoading: documentsLoading } = useDocList()
  const { data: snippetPage, isLoading: snippetsLoading } = useAigcSnippets({
    category: STYLE_SNIPPET_CATEGORY
  })
  const imageMedia = mediaPage?.list ?? []
  const documents = documentList ?? []
  const styleSnippets = snippetPage?.list ?? []
  const selectedStyleName = styleSnippets.find(
    (snippet) => snippet.id === form.defaultStyleSnippetId
  )?.name
  const creating = createVersion.isPending || resolvingDocuments.value
  const logoInputRef = useRef<HTMLInputElement>(null)
  // Logo 保留透明通道，压缩输出 PNG
  const { upload: uploadLogoFile, uploading: logoFileUploading } = useFileUpload({
    outputFormat: "image/png"
  })
  const materializeImage = useMaterializeUploadedImage()
  const logoUploading = logoFileUploading || materializeImage.isPending
  const startDrafting = useStartAigcBrandDrafting()
  const resolvingDraftDocuments = useBoolean(false)
  const [draftingTaskId, setDraftingTaskId] = useState<string | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)
  const { data: draftingTask } = useTaskDetails(draftingTaskId)
  const drafting =
    resolvingDraftDocuments.value || startDrafting.isPending || draftingTaskId !== null

  // 新版本以当前发布版本（没有时取最新版本）为底稿预填；版本列表加载后只预填一次，用户编辑不被覆盖
  const baseVersion =
    versions.find((version) => version.id === profile?.currentVersionId) ?? versions.at(0)
  const prefillKey = profile && !isLoading ? `${profile.id}:${baseVersion?.id ?? "none"}` : null
  const [prefilledKey, setPrefilledKey] = useState<string | null>(null)
  if (prefillKey !== null && prefillKey !== prefilledKey) {
    setPrefilledKey(prefillKey)
    setForm(versionToForm(baseVersion))
    // 切换品牌时丢弃上一品牌未完成的起草任务，避免结果写入错误的表单
    setDraftingTaskId(null)
    setDraftError(null)
  }

  // 起草任务进入终态后回填表单或给出错误；处理后清空 taskId 停止跟踪，保证只回填一次
  useEffect(() => {
    if (!draftingTask || draftingTask.taskId !== draftingTaskId) return
    if (draftingTask.status === "FAILED" || draftingTask.status === "CANCELED") {
      setDraftError(draftingTask.status === "FAILED" ? "根据资料生成失败" : "生成任务已取消")
      setDraftingTaskId(null)
      return
    }
    if (draftingTask.status !== "COMPLETED") return
    setDraftingTaskId(null)
    const draft = draftingTask.rootResult
      ? parseAigcBrandDraft(draftingTask.rootResult.result)
      : null
    if (draft === null) {
      setDraftError("生成结果无法识别")
      return
    }
    if (Object.keys(draft).length === 0) {
      setDraftError("未从资料中提取到可填写的内容")
      return
    }
    // 展开为对象字面量类型，满足表单的字符串索引签名
    setForm({ ...draft })
    notify.success("已根据资料填写，请检查后创建草稿")
  }, [draftingTask, draftingTaskId, setForm])

  async function handleLogoFile(file: File) {
    if (!file.type.startsWith("image/")) {
      notify.error("请选择图片文件")
      return
    }
    try {
      const uploaded = await uploadLogoFile(file)
      const media = await materializeImage.mutateAsync({ fileId: uploaded.fileId, name: file.name })
      setForm({ logoMediaVersionId: media.currentVersion.id })
      notify.success("Logo 已上传")
    } catch (failure) {
      notify.error(failure instanceof Error ? failure.message : "Logo 上传失败")
    }
  }

  function handleLogoInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (file) void handleLogoFile(file)
  }

  /** 以所选资料的当前版本发起起草任务；每次点击生成新的幂等 requestId */
  async function draftFromDocuments() {
    if (!profile || form.documentIds.length === 0) return
    setDraftError(null)
    resolvingDraftDocuments.onTrue()
    let documentVersionIds: number[] | null = null
    try {
      documentVersionIds = await resolveDocumentVersionIds()
    } catch (failure) {
      setDraftError(failure instanceof Error ? failure.message : "读取文档版本失败")
    } finally {
      resolvingDraftDocuments.onFalse()
    }
    if (documentVersionIds === null) return
    if (documentVersionIds.length > MAX_DRAFTING_DOCUMENTS) {
      setDraftError(`根据资料生成最多支持 ${MAX_DRAFTING_DOCUMENTS} 份资料`)
      return
    }
    startDrafting.mutate(
      {
        profileId: profile.id,
        data: { documentVersionIds, requestId: crypto.randomUUID() }
      },
      {
        onSuccess: ({ taskId }) => setDraftingTaskId(taskId),
        onError: (failure) =>
          setDraftError(failure instanceof Error ? failure.message : "发起生成失败")
      }
    )
  }
  /** 文档列表只含当前工作区文档；不在列表中的已引用文档用版本里冻结的标题展示 */
  const referencedTitles = new Map(
    versions.flatMap((version) =>
      (version.documents ?? []).flatMap((document) =>
        document.documentId !== null && document.title
          ? [[document.documentId, document.title] as const]
          : []
      )
    )
  )
  const selectedDocumentTitles = form.documentIds.map(
    (documentId) =>
      documents.find((document) => document.id === documentId)?.title ??
      referencedTitles.get(documentId) ??
      `文档 #${documentId}`
  )

  /** 将所选文档解析为当前精确版本 ID；任一文档没有当前版本时返回 null 并提示。 */
  async function resolveDocumentVersionIds(): Promise<number[] | null> {
    const details = await Promise.all(
      form.documentIds.map((documentId) =>
        queryClient.fetchQuery({
          queryKey: docKeys.detail(documentId),
          queryFn: () => documentApi.get(documentId)
        })
      )
    )
    const versionIds: number[] = []
    const missingTitles: string[] = []
    for (const detail of details) {
      if (detail.currentVersionId) versionIds.push(detail.currentVersionId)
      else missingTitles.push(detail.title)
    }
    if (missingTitles.length > 0) {
      notify.error(`${missingTitles.join("、")} 尚无可引用的文档版本`)
      return null
    }
    return versionIds
  }

  async function createDraft() {
    if (!profile) return
    resolvingDocuments.onTrue()
    let documentVersionIds: number[] | null = null
    try {
      documentVersionIds = await resolveDocumentVersionIds()
    } catch (failure) {
      notify.error(failure instanceof Error ? failure.message : "读取文档版本失败")
    } finally {
      resolvingDocuments.onFalse()
    }
    if (documentVersionIds === null) return
    const rules: AigcBrandRules = {}
    if (form.defaultStyleSnippetId !== null) {
      rules.defaultStyleSnippetId = form.defaultStyleSnippetId
    }
    const defaultCta = optional(form.defaultCta)
    if (defaultCta) rules.defaultCta = defaultCta
    createVersion.mutate(
      {
        profileId: profile.id,
        data: {
          expectedProfileVersion: profile.version,
          positioning: optional(form.positioning),
          audience: optional(form.audience),
          toneOfVoice: optional(form.toneOfVoice),
          visualStyle: optional(form.visualStyle),
          disclaimer: optional(form.disclaimer),
          forbiddenItems: optional(form.forbiddenItems),
          rules,
          mediaVersionIds: [],
          documentVersionIds,
          logoMediaVersionId: form.logoMediaVersionId
        }
      },
      {
        onSuccess: () => {
          notify.success("品牌资料草稿版本已创建")
        }
      }
    )
  }

  return (
    <Sheet open={profile !== null} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{profile?.name ?? "品牌资料"} · 版本</SheetTitle>
          <SheetDescription>
            草稿发布后成为项目可绑定的不可变 BrandProfileVersion。
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-6 px-4 pb-4">
          <section className="flex flex-col gap-3 rounded-xl border p-4">
            <div>
              <h3 className="font-medium">创建资料草稿</h3>
              <p className="text-muted-foreground text-sm">
                一次设置，新建项目选择该品牌时自动用于填写项目设置。
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label htmlFor={`${id}-positioning`} className="text-sm">
                  品牌定位
                </label>
                <Input
                  id={`${id}-positioning`}
                  value={form.positioning}
                  onChange={(event) => setForm({ positioning: event.target.value })}
                />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor={`${id}-audience`} className="text-sm">
                  目标受众
                </label>
                <Input
                  id={`${id}-audience`}
                  value={form.audience}
                  onChange={(event) => setForm({ audience: event.target.value })}
                />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor={`${id}-tone`} className="text-sm">
                  表达语气
                </label>
                <Input
                  id={`${id}-tone`}
                  value={form.toneOfVoice}
                  onChange={(event) => setForm({ toneOfVoice: event.target.value })}
                />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor={`${id}-visual`} className="text-sm">
                  视觉风格
                </label>
                <Input
                  id={`${id}-visual`}
                  value={form.visualStyle}
                  onChange={(event) => setForm({ visualStyle: event.target.value })}
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-disclaimer`} className="text-sm">
                必要声明
              </label>
              <Textarea
                id={`${id}-disclaimer`}
                value={form.disclaimer}
                onChange={(event) => setForm({ disclaimer: event.target.value })}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-forbidden`} className="text-sm">
                禁用项
              </label>
              <Textarea
                id={`${id}-forbidden`}
                value={form.forbiddenItems}
                onChange={(event) => setForm({ forbiddenItems: event.target.value })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <span className="text-sm">品牌 Logo</span>
                <div className="flex items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/30">
                    {logoMedia ? (
                      // biome-ignore lint/performance/noImgElement: 媒体 URL 由后端动态签名
                      <img
                        src={logoMedia.currentVersion.thumbnailUrl ?? logoMedia.currentVersion.url}
                        alt={logoMedia.name}
                        className="size-full object-contain"
                      />
                    ) : (
                      <ImageIcon className="text-muted-foreground" />
                    )}
                  </div>
                  <Select
                    value={
                      form.logoMediaVersionId === null
                        ? NO_SELECTION
                        : String(form.logoMediaVersionId)
                    }
                    onValueChange={(value) =>
                      setForm({
                        logoMediaVersionId: value && value !== NO_SELECTION ? Number(value) : null
                      })
                    }
                    disabled={mediaLoading}
                  >
                    <SelectTrigger className="w-full min-w-0">
                      <SelectValue>
                        {logoMedia?.name ?? (mediaLoading ? "正在加载图片…" : "从媒体库选择 Logo")}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value={NO_SELECTION}>不设置 Logo</SelectItem>
                        {imageMedia.map((media) => (
                          <SelectItem key={media.id} value={String(media.currentVersion.id)}>
                            {media.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <input
                    ref={logoInputRef}
                    id={`${id}-logo-upload`}
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={logoUploading}
                    onChange={handleLogoInputChange}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    disabled={logoUploading}
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Upload /> {logoUploading ? "上传中…" : "上传"}
                  </Button>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-sm">默认视觉风格</span>
                <Select
                  value={
                    form.defaultStyleSnippetId === null
                      ? NO_SELECTION
                      : String(form.defaultStyleSnippetId)
                  }
                  onValueChange={(value) =>
                    setForm({
                      defaultStyleSnippetId: value && value !== NO_SELECTION ? Number(value) : null
                    })
                  }
                  disabled={snippetsLoading}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {selectedStyleName ?? (snippetsLoading ? "正在加载风格…" : "不指定风格")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={NO_SELECTION}>不指定风格</SelectItem>
                      {styleSnippets.map((snippet) => (
                        <SelectItem key={snippet.id} value={String(snippet.id)}>
                          {snippet.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-cta`} className="text-sm">
                默认 CTA
              </label>
              <Input
                id={`${id}-cta`}
                value={form.defaultCta}
                onChange={(event) => setForm({ defaultCta: event.target.value })}
                placeholder="例如：私信领取报价、立即预约体验"
              />
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm">产品服务资料</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!profile || form.documentIds.length === 0 || drafting}
                  onClick={() => void draftFromDocuments()}
                >
                  <Sparkles /> {drafting ? "生成中…" : "根据资料生成"}
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">
                选择价格、服务内容、案例等文档；生成时只摘录其中的事实，创建时固定引用文档当前版本。
              </p>
              {drafting ? (
                <p className="text-muted-foreground text-xs" aria-live="polite">
                  正在根据资料生成…
                </p>
              ) : draftError ? (
                <div
                  className="flex items-center justify-between gap-2 rounded-lg border border-destructive/40 px-3 py-2"
                  role="alert"
                >
                  <p className="text-destructive text-xs">{draftError}</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={!profile || form.documentIds.length === 0}
                    onClick={() => void draftFromDocuments()}
                  >
                    <RotateCcw /> 重试
                  </Button>
                </div>
              ) : null}
              <ProjectDocumentPicker
                values={form.documentIds}
                options={documents}
                loading={documentsLoading}
                emptyText="文档库暂无文档，可先在文档中心创建产品服务资料。"
                onValueChange={(documentIds) => setForm({ documentIds })}
              />
              {selectedDocumentTitles.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {selectedDocumentTitles.map((title, index) => (
                    <Badge key={form.documentIds[index]} variant="secondary">
                      {title}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
            <Button
              type="button"
              className="self-end"
              disabled={!profile || creating}
              onClick={() => void createDraft()}
            >
              <Plus /> {creating ? "创建中…" : "创建草稿版本"}
            </Button>
          </section>

          <section className="flex flex-col gap-3">
            <h3 className="font-medium">版本历史</h3>
            {isLoading ? (
              <Skeleton className="h-28 w-full" />
            ) : versions.length === 0 ? (
              <p className="rounded-xl border border-dashed p-4 text-center text-muted-foreground text-sm">
                暂无品牌资料版本
              </p>
            ) : (
              versions.map((version) => (
                <div
                  key={version.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-sm">版本 {version.versionNo}</p>
                      <Badge variant={version.status === "published" ? "secondary" : "outline"}>
                        {version.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-muted-foreground text-xs">
                      {version.positioning ||
                        version.audience ||
                        version.toneOfVoice ||
                        "尚未填写资料摘要"}
                    </p>
                    <p className="mt-1 text-muted-foreground text-xs">
                      {version.logoMediaVersionId ? "已设 Logo · " : ""}
                      {typeof version.rules?.defaultCta === "string"
                        ? `CTA：${version.rules.defaultCta}`
                        : "未设 CTA"}
                    </p>
                    {version.documentVersionIds.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {(version.documents ?? []).map((document) => {
                          const title = document.title ?? `文档版本 #${document.documentVersionId}`
                          const documentId = document.documentId
                          return documentId === null ? (
                            <Badge key={document.documentVersionId} variant="outline">
                              {title}
                            </Badge>
                          ) : (
                            <Button
                              key={document.documentVersionId}
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() =>
                                setPreviewTarget({
                                  documentId,
                                  documentVersionId: document.documentVersionId,
                                  title
                                })
                              }
                            >
                              <FileText /> {title}
                            </Button>
                          )
                        })}
                      </div>
                    ) : (
                      <p className="mt-1 text-muted-foreground text-xs">未关联资料文档</p>
                    )}
                  </div>
                  {version.status === "draft" && profile ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={publishVersion.isPending}
                      onClick={() =>
                        publishVersion.mutate(
                          {
                            profileId: profile.id,
                            versionId: version.id,
                            expectedProfileVersion: profile.version,
                            expectedVersion: version.version
                          },
                          {
                            onSuccess: () => {
                              notify.success("品牌资料版本已发布并设为当前版本")
                              onOpenChange(false)
                            }
                          }
                        )
                      }
                    >
                      <Send /> 发布
                    </Button>
                  ) : null}
                </div>
              ))
            )}
          </section>
        </div>
        <BrandDocumentPreviewDialog
          target={previewTarget}
          onOpenChange={(open) => {
            if (!open) setPreviewTarget(null)
          }}
        />
      </SheetContent>
    </Sheet>
  )
}

function BrandCard({
  profile,
  onEdit,
  onVersions
}: {
  profile: AigcBrandProfile
  onEdit: () => void
  onVersions: () => void
}) {
  const confirm = useBoolean()
  const remove = useDeleteAigcBrandProfile()
  const Icon = profile.kind === "personal_ip" ? UserRound : Building2

  return (
    <>
      <GlassCard
        interactive
        role="button"
        tabIndex={0}
        className="cursor-pointer"
        onClick={onVersions}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            onVersions()
          }
        }}
      >
        <GlassCardBody className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon />
              </div>
              <div className="min-w-0">
                <h2 className="truncate font-medium">{profile.name}</h2>
                <p className="text-muted-foreground text-xs">{profile.industry ?? "未设置行业"}</p>
              </div>
            </div>
            <NeonChip tone="violet" size="sm">
              {KIND_LABELS[profile.kind]}
            </NeonChip>
          </div>
          <p className="text-muted-foreground text-sm">
            {profile.currentVersionId
              ? `当前发布版本 #${profile.currentVersionId}`
              : "尚未发布品牌资料版本"}
          </p>
          {/* 操作按钮各自阻止冒泡，避免同时触发卡片点击 */}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={(event) => {
                event.stopPropagation()
                onVersions()
              }}
            >
              <FileClock />
              版本管理
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(event) => {
                event.stopPropagation()
                onEdit()
              }}
            >
              <Pencil />
              编辑身份
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(event) => {
                event.stopPropagation()
                confirm.onTrue()
              }}
            >
              <Trash2 />
              删除
            </Button>
          </div>
        </GlassCardBody>
      </GlassCard>
      <ConfirmDialog
        open={confirm.value}
        onOpenChange={confirm.setValue}
        title="删除品牌身份"
        description={`确定删除「${profile.name}」吗？存在品牌版本时后端会拒绝删除。`}
        confirmText="删除"
        variant="destructive"
        onConfirm={() =>
          remove.mutate(profile.id, { onSuccess: () => notify.success("品牌身份已删除") })
        }
      />
    </>
  )
}

export function BrandProfilesView() {
  const editor = useBoolean()
  const [editing, setEditing] = useState<AigcBrandProfile | null>(null)
  const [versionProfile, setVersionProfile] = useState<AigcBrandProfile | null>(null)
  const { data, isLoading } = useAigcBrandProfiles()
  const profiles = data?.list ?? []

  function openCreate() {
    setEditing(null)
    editor.onTrue()
  }

  return (
    <div className="relative h-full overflow-y-auto">
      <SectionHaze variant="violet" />
      <div className="relative mx-auto flex max-w-6xl flex-col gap-6 p-6">
        <header className="flex items-center justify-between gap-4">
          <div>
            <h1 className="font-semibold text-xl">品牌 · IP 资料</h1>
            <p className="text-muted-foreground text-sm">稳定身份与不可变发布版本分离管理。</p>
          </div>
          <GlowButton tone="violet" onClick={openCreate}>
            <Plus />
            新建身份
          </GlowButton>
        </header>
        {isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={`brand-${index}`} className="h-48 rounded-2xl" />
            ))}
          </div>
        ) : profiles.length === 0 ? (
          <GlassCard glow="none">
            <Empty className="min-h-72">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Building2 />
                </EmptyMedia>
                <EmptyTitle>还没有品牌 / IP 身份</EmptyTitle>
                <EmptyDescription>先建立稳定身份，再创建并发布品牌资料版本。</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button type="button" onClick={openCreate}>
                  <Plus />
                  新建身份
                </Button>
              </EmptyContent>
            </Empty>
          </GlassCard>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {profiles.map((profile) => (
              <BrandCard
                key={profile.id}
                profile={profile}
                onEdit={() => {
                  setEditing(profile)
                  editor.onTrue()
                }}
                onVersions={() => setVersionProfile(profile)}
              />
            ))}
          </div>
        )}
      </div>
      <BrandProfileSheet open={editor.value} onOpenChange={editor.setValue} profile={editing} />
      <BrandVersionSheet
        profile={versionProfile}
        onOpenChange={(open) => {
          if (!open) setVersionProfile(null)
        }}
      />
    </div>
  )
}
