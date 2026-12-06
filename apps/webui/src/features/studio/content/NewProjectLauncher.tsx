/**
 * Content Studio 项目类型优先创建器。
 * @author AaronZZH & Kiro
 */

"use client"

import { useBoolean } from "@aaf/hooks"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Check,
  ChevronRight,
  CircleAlert,
  FilePlus2,
  ImageIcon,
  LoaderCircle,
  Plus,
  Sparkles,
  Star,
  Upload,
  X
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useId, useRef, useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { GlassCard, GlassCardBody, GlowButton } from "@/components/studio"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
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
import { Progress } from "@/components/ui/progress"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  type AigcBlueprintSlotTemplate,
  type AigcBrandProfile,
  type AigcChannelCode,
  type AigcProjectBlueprint,
  type AigcProjectCreationProposalRef,
  type AigcProjectGenerationProposal,
  type AigcProjectInitializationField,
  type AigcProjectInitializationFieldKey,
  type AigcProjectType,
  type AigcProjectTypeCode,
  type AssistantBlueprintCreationContext,
  type AssistantBlueprintCreationDocument,
  type AssistantBlueprintProposalView,
  assistantBlueprintCreationContextFingerprint,
  useAigcBrandProfiles,
  useAigcBrandVersions,
  useAigcChannelSpecs,
  useAigcProjectBlueprints,
  useAigcProjectCreationDraftProposals,
  useAigcProjectTypes,
  useAigcSnippets,
  useApproveAndStartAigcProjectCreationDraftGeneration,
  useMaterializeAigcProject,
  useProposeAigcProjectCreationDraftGeneration,
  useReviseAigcProjectCreationDraftGenerationProposal
} from "@/lib/api/rest/ai/aigc"
import { useTaskDetails } from "@/lib/api/rest/ai/task"
import { useCreateDocument, useDocList, useDocuments } from "@/lib/api/rest/system/document"
import { useEntityAccess } from "@/lib/api/rest/user/permission"
import { paths } from "@/lib/constants/paths"
import { useFileUpload } from "@/lib/hooks/use-file-upload"
import { usePermissionGuard } from "@/lib/hooks/use-permission-guard"
import { AssistantBlueprintProposalPanel } from "./AssistantBlueprintProposalPanel"
import {
  ASSISTANT_REFERENCE_FIELD_KEY,
  AUTO_FILL_DEBOUNCE_MS,
  autoFillTriggerKey,
  buildLauncherDocuments,
  buildMaterialsInstructionLine,
  DEFAULT_REFERENCE_MAX_COUNT,
  decideSubmitAutoFill,
  deriveProjectNameFromDescription,
  hasAnyMaterialSource,
  type MaterialSources,
  pickDefaultStyleSnippetId,
  resolveCreatedDocumentSlot,
  visibleStyleSnippets
} from "./new-project-materials"
import {
  type AigcInitializationResultEntry,
  hasAigcInitializationValue,
  type NewProjectFormValues,
  newProjectSchema,
  parseAigcInitializationResults
} from "./new-project-schema"
import { AUTOSTART_GENERATE, AUTOSTART_QUERY_KEY } from "./one-click-generation"
import {
  type InitializationSelectSpec,
  parseInitializationSelects
} from "./project-initialization-fields"
import { getChannelLabel, getObjectTypeConfig, getProjectTypeConfig } from "./project-type-config"

const PRODUCTION_MODE_LABELS: Record<NewProjectFormValues["productionMode"], string> = {
  standard: "标准制作",
  short_drama: "短剧",
  motion_comic: "动态漫"
}

const CREATION_DRAFT_FIELD_KEYS = new Set<AigcProjectInitializationFieldKey>([
  "description",
  "background",
  "targetAudience",
  "requirements",
  "constraints",
  "keyFacts",
  "keyMessages",
  "styleGuidance",
  "successCriteria",
  "deliveryRequirements",
  "locale",
  "additionalContext"
])

/** 风格片段分类值，与片段库约定一致。 */
const STYLE_SNIPPET_CATEGORY = "风格"
/** 风格下拉“不使用风格”的占位值；写入表单时存为 null。 */
const NO_STYLE_SNIPPET = "__no_style__"

/** 将 JSON 字段的表单值规整为对象，非对象时返回空对象。 */
function toRecordValue(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/** 下拉项的字符串取值；风格片段未选时为占位值。 */
function selectValueOf(select: InitializationSelectSpec, record: Record<string, unknown>): string {
  const raw = record[select.key]
  if (raw === undefined || raw === null) {
    return select.source === "STYLE_SNIPPET" ? NO_STYLE_SNIPPET : ""
  }
  return String(raw)
}

const ASSISTANT_INITIALIZATION_FIELDS: AigcProjectInitializationField[] = [
  {
    key: "description",
    label: "项目目标",
    description: "说明项目希望解决的问题与最终目标。",
    valueType: "TEXTAREA",
    required: true,
    affectsStructure: true
  },
  {
    key: "targetAudience",
    label: "目标受众",
    description: "描述内容面向的人群、场景与核心诉求。",
    valueType: "TEXTAREA",
    affectsStructure: true
  },
  {
    key: "requirements",
    label: "内容要求",
    description: "每行一项，列出必须产出的内容或格式。",
    valueType: "STRING_LIST",
    required: true,
    affectsStructure: true
  },
  {
    key: "constraints",
    label: "约束",
    description: "每行一项，列出时间、合规、风格或资源限制。",
    valueType: "STRING_LIST",
    affectsStructure: true
  },
  {
    key: "successCriteria",
    label: "成功标准",
    description: "每行一项，说明如何判断项目交付完成。",
    valueType: "STRING_LIST",
    affectsStructure: true
  },
  {
    key: "additionalContext",
    label: "参考信息",
    description: "补充背景、素材说明或希望 Assistant 特别关注的信息。",
    valueType: "TEXTAREA",
    affectsStructure: true
  }
]

interface AppliedCreationProposal extends AigcProjectCreationProposalRef {
  targetKeys: AigcProjectInitializationFieldKey[]
}

interface ApprovalIntent {
  operationKey: string
  idempotencyKey: string
}

function proposalErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "操作失败，请稍后重试。"
}

function taskStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    DRAFT: "草稿",
    PLANNING: "规划中",
    READY: "待执行",
    RUNNING: "处理中",
    VERIFYING: "汇总中",
    AWAITING_AUTHORIZATION: "等待授权",
    AWAITING_CLARIFICATION: "等待补充信息",
    PAUSING: "暂停中",
    PAUSED: "已暂停",
    CANCELING: "取消中",
    COMPLETED: "已完成",
    CANCELED: "已取消",
    FAILED: "失败"
  }
  return labels[status] ?? status
}

interface BrandProfileSelectProps {
  profiles: AigcBrandProfile[]
  value?: number
  onChange: (value?: number) => void
  disabled?: boolean
}

export function BrandProfileSelect({
  profiles,
  value,
  onChange,
  disabled = false
}: BrandProfileSelectProps) {
  return (
    <Select
      value={value === undefined ? "none" : String(value)}
      onValueChange={(next) => onChange(next && next !== "none" ? Number(next) : undefined)}
      disabled={disabled}
    >
      <SelectTrigger className="w-full sm:w-72">
        <SelectValue>
          {profiles.find((profile) => profile.id === value)?.name ?? "选择已发布品牌 / IP 资料"}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value="none">暂不选择</SelectItem>
          {profiles.map((profile) => (
            <SelectItem key={profile.id} value={String(profile.id)}>
              {profile.name}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

interface ProjectTypePickerProps {
  types: AigcProjectType[]
  value?: AigcProjectTypeCode
  onChange: (value: AigcProjectTypeCode) => void
}

export function ProjectTypePicker({ types, value, onChange }: ProjectTypePickerProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-1 overflow-x-auto px-1 pb-2">
        <ToggleGroup
          value={value ? [value] : []}
          onValueChange={(values: string[]) => {
            const next = values.at(-1)
            if (next) onChange(next)
          }}
          variant="outline"
          className="flex w-max min-w-full justify-start gap-2"
        >
          {types.map((type) => {
            const config = getProjectTypeConfig(type)
            const Icon = config.icon
            return (
              <ToggleGroupItem
                key={type.code}
                value={type.code}
                aria-label={config.label}
                className="h-auto min-h-16 w-40 shrink-0 flex-col items-start gap-1.5 px-3 py-2.5 text-left"
              >
                <span className="flex w-full items-center justify-between">
                  <Icon />
                  {value === type.code ? <Check /> : null}
                </span>
                <span className="font-medium text-sm">{config.label}</span>
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
      </div>
    </div>
  )
}

interface ChannelPickerProps {
  channels: AigcChannelCode[]
  value: AigcChannelCode[]
  onChange: (value: AigcChannelCode[]) => void
}

export function ChannelPicker({ channels, value, onChange }: ChannelPickerProps) {
  return (
    <div className="flex flex-wrap gap-3">
      {channels.map((channel) => {
        const checked = value.includes(channel)
        return (
          <Label
            key={channel}
            className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm"
          >
            <Checkbox
              checked={checked}
              onCheckedChange={(nextChecked) =>
                onChange(
                  nextChecked === true
                    ? checked
                      ? value
                      : [...value, channel]
                    : value.filter((item) => item !== channel)
                )
              }
            />
            {getChannelLabel(channel)}
          </Label>
        )
      })}
    </div>
  )
}

interface ProjectBlueprintPickerProps {
  blueprints: AigcProjectBlueprint[]
  value?: number
  onChange: (value: number) => void
}

function ProjectBlueprintPicker({ blueprints, value, onChange }: ProjectBlueprintPickerProps) {
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-2">
      <ToggleGroup
        value={value === undefined ? [] : [String(value)]}
        onValueChange={(values: string[]) => {
          const next = Number(values.at(-1))
          if (Number.isFinite(next) && next > 0) onChange(next)
        }}
        variant="outline"
        className="flex w-max min-w-full justify-start gap-2"
      >
        {blueprints.map((blueprint) => (
          <ToggleGroupItem
            key={blueprint.id}
            value={String(blueprint.id)}
            aria-label={`选择项目模板 ${blueprint.name}`}
            className="h-auto min-h-28 w-64 shrink-0 flex-col items-start gap-2 px-4 py-3 text-left"
          >
            <span className="flex w-full items-center justify-between gap-2">
              <span className="truncate font-medium text-sm">{blueprint.name}</span>
              {value === blueprint.id ? <Check /> : null}
            </span>
            <span className="line-clamp-2 text-muted-foreground text-xs leading-5">
              {blueprint.description || "已发布项目模板"}
            </span>
            <span className="text-muted-foreground text-xs">v{blueprint.blueprintVersion}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

function createCoverIdempotencyKey(): string {
  return `project-cover-${globalThis.crypto.randomUUID()}`
}

/** 去除 displayNamePattern 中的 %02d 等 printf 序号占位符，预览阶段不展示具体序号。 */
function stripSlotNamePattern(pattern: string): string {
  return pattern.replace(/%0?\d*d/g, "").trim()
}

interface BlueprintActionStep {
  actionKey: string
  targetTemplateKey: string
  dependencyTemplateKeys: string[]
}

/** 从蓝图 actionSpec（后端未强类型的 JSON）中防御性解析生成流程步骤。 */
function parseBlueprintActions(
  actionSpec: Record<string, unknown> | undefined
): BlueprintActionStep[] {
  const actions = actionSpec?.actions
  if (!Array.isArray(actions)) return []
  return actions.flatMap((item) => {
    if (typeof item !== "object" || item === null) return []
    const record = item as Record<string, unknown>
    const actionKey = record.actionKey
    const targetTemplateKey = record.targetTemplateKey
    if (typeof actionKey !== "string" || typeof targetTemplateKey !== "string") return []
    const dependencyTemplateKeys = Array.isArray(record.dependencyTemplateKeys)
      ? record.dependencyTemplateKeys.filter((key): key is string => typeof key === "string")
      : []
    return [{ actionKey, targetTemplateKey, dependencyTemplateKeys }]
  })
}

/** 按 parentTemplateKey 构建产物层级并渲染可折叠树形结构。 */
function SlotProductTree({ templates }: { templates: AigcBlueprintSlotTemplate[] }) {
  const sorted = [...templates].toSorted(
    (left, right) => (left.orderNo ?? 0) - (right.orderNo ?? 0)
  )
  const roots = sorted.filter((template) => !template.parentTemplateKey)
  const childrenByParent = new Map<string, AigcBlueprintSlotTemplate[]>()
  for (const template of sorted) {
    if (!template.parentTemplateKey) continue
    const list = childrenByParent.get(template.parentTemplateKey) ?? []
    list.push(template)
    childrenByParent.set(template.parentTemplateKey, list)
  }

  function renderNode(template: AigcBlueprintSlotTemplate) {
    const children = childrenByParent.get(template.templateKey) ?? []
    const config = getObjectTypeConfig(
      template.objectType as Parameters<typeof getObjectTypeConfig>[0]
    )
    const Icon = config?.icon ?? ImageIcon
    const isRequired = (template.defaultContractRole ?? "REQUIRED") === "REQUIRED"

    const row = (
      <div className="flex items-center gap-2 py-1.5">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 shrink items-center gap-1 truncate text-sm">
          {(template.displayNamePattern && stripSlotNamePattern(template.displayNamePattern)) ||
            config?.label ||
            template.templateKey}
          {isRequired ? (
            <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="必需" />
          ) : null}
        </span>
        <span className="ml-auto shrink-0 text-muted-foreground text-xs">
          ×{template.defaultCount}
        </span>
      </div>
    )

    if (children.length === 0) {
      return <li key={template.templateKey}>{row}</li>
    }

    return (
      <li key={template.templateKey}>
        <Collapsible defaultOpen>
          <CollapsibleTrigger className="flex w-full items-center gap-1 text-left [&[data-panel-open]_svg[data-tree-caret]]:rotate-90">
            <ChevronRight
              data-tree-caret
              className="size-3.5 shrink-0 text-muted-foreground transition-transform"
            />
            <div className="min-w-0 flex-1">{row}</div>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="ml-5 flex flex-col border-muted-foreground/20 border-l pl-3">
              {children.map((child) => renderNode(child))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      </li>
    )
  }

  if (roots.length === 0) {
    return <p className="text-muted-foreground text-sm">该项目模板没有预设产物。</p>
  }

  return <ul className="flex flex-col">{roots.map((template) => renderNode(template))}</ul>
}

/** 按顺序渲染生成流程步骤条。 */
function BlueprintActionSteps({
  steps,
  slotLabelByKey
}: {
  steps: BlueprintActionStep[]
  slotLabelByKey: Map<string, string>
}) {
  if (steps.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-3 text-muted-foreground text-sm">
        该项目模板没有预设生成流程。
      </p>
    )
  }

  return (
    <ol className="flex flex-col">
      {steps.map((step, index) => (
        <li key={step.actionKey} className="flex gap-3">
          <div className="flex flex-col items-center">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 font-medium text-primary text-xs">
              {index + 1}
            </span>
            {index < steps.length - 1 ? (
              <span className="w-px flex-1 bg-muted-foreground/20" />
            ) : null}
          </div>
          <div className="min-w-0 flex-1 pb-4">
            <p className="text-sm">
              {slotLabelByKey.get(step.targetTemplateKey) ?? step.targetTemplateKey}
            </p>
            <p className="text-muted-foreground text-xs">
              {step.dependencyTemplateKeys.length > 0
                ? `依赖：${step.dependencyTemplateKeys
                    .map((key) => slotLabelByKey.get(key) ?? key)
                    .join("、")}`
                : "无前置依赖"}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}

interface CreationDraftSuggestionPanelProps {
  blueprintVersionId: number
  fields: AigcProjectInitializationField[]
  /** 本批要生成的初始化字段；由调用方按单字段按钮或"补全空白字段"入口决定。 */
  targetKeys: AigcProjectInitializationFieldKey[]
  /** 根据当前项目上下文生成的可编辑默认指令。 */
  defaultInstruction: string
  onApply: (values: AigcInitializationResultEntry[], proposal: AppliedCreationProposal) => void
  /** 退出本批 AI 补全；不影响已经启动的生成任务。 */
  onCancel: () => void
  /** 自动模式：挂载即按默认指令提议并确认生成，完成后自动填入，只渲染紧凑状态行。 */
  autoRun?: boolean
  /** 自动模式结束时回调：done 为已填入，failed 为提议、执行或解析失败。 */
  onAutoSettled?: (status: "done" | "failed") => void
}

type AutoFillOutcome = "done" | "failed"

function CreationDraftSuggestionPanel({
  blueprintVersionId,
  fields,
  targetKeys,
  defaultInstruction,
  onApply,
  onCancel,
  autoRun = false,
  onAutoSettled
}: CreationDraftSuggestionPanelProps) {
  const instructionId = useId()
  const [draftId, setDraftId] = useState<string | null>(null)
  const [activeProposalId, setActiveProposalId] = useState<string | null>(null)
  const [instruction, setInstruction] = useState(defaultInstruction)
  const [approvalIntent, setApprovalIntent] = useState<ApprovalIntent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const proposalsQuery = useAigcProjectCreationDraftProposals(draftId)
  const propose = useProposeAigcProjectCreationDraftGeneration()
  const revise = useReviseAigcProjectCreationDraftGenerationProposal()
  const approveAndStart = useApproveAndStartAigcProjectCreationDraftGeneration()

  const targetKeySignature = [...targetKeys].sort().join(",")

  // biome-ignore lint/correctness/useExhaustiveDependencies: 本批字段集合变化即按当前上下文重置草稿状态，用户编辑的指令不随表单值变化被覆盖
  useEffect(() => {
    setActiveProposalId(null)
    setInstruction(defaultInstruction)
    setApprovalIntent(null)
    setError(null)
  }, [targetKeySignature])

  const proposalCandidates = [
    approveAndStart.data,
    revise.data,
    propose.data,
    ...(proposalsQuery.data ?? [])
  ].filter((proposal): proposal is AigcProjectGenerationProposal => proposal !== undefined)
  const activeProposal = proposalCandidates
    .filter((proposal) => proposal.proposalId === activeProposalId)
    .toSorted((left, right) => right.proposalVersion - left.proposalVersion)
    .at(0)
  const taskQuery = useTaskDetails(activeProposal?.linkedTaskId ?? null)
  const task = taskQuery.data
  const targetFields = targetKeys
    .map((key) => fields.find((field) => field.key === key))
    .filter((field): field is AigcProjectInitializationField => field !== undefined)
  /** 提案目标集合与本批字段集合是否逐一对应；顺序无关。 */
  const matchesTargetKeys = (proposal: AigcProjectGenerationProposal) =>
    proposal.items.length === targetKeys.length &&
    [...proposal.items.map((item) => item.targetKey)].sort().join(",") === targetKeySignature
  const isEditingCurrentProposal =
    activeProposal?.status === "AWAITING_CONFIRMATION" &&
    activeProposal.scopeKind === "CREATION_DRAFT" &&
    activeProposal.draftId === draftId &&
    activeProposal.blueprintVersionId === blueprintVersionId &&
    matchesTargetKeys(activeProposal)
  const instructionChanged =
    isEditingCurrentProposal &&
    activeProposal.items.some((item) => item.generationInstruction.trim() !== instruction.trim())
  const generationPending = propose.isPending || revise.isPending || approveAndStart.isPending

  function acceptProposal(proposal: AigcProjectGenerationProposal): boolean {
    if (
      proposal.scopeKind !== "CREATION_DRAFT" ||
      proposal.draftId === null ||
      proposal.blueprintVersionId !== blueprintVersionId ||
      !matchesTargetKeys(proposal)
    ) {
      setError("服务端返回内容与本次补全设置不一致，请重新生成。")
      return false
    }
    setDraftId(proposal.draftId)
    setActiveProposalId(proposal.proposalId)
    setError(null)
    return true
  }

  function approveProposal(proposal: AigcProjectGenerationProposal) {
    if (
      proposal.status !== "AWAITING_CONFIRMATION" ||
      proposal.draftId === null ||
      proposal.items.length === 0 ||
      !matchesTargetKeys(proposal)
    ) {
      setError("本次补全设置已失效，请重新生成。")
      return
    }
    const approvedItemKeys = proposal.items.map((item) => item.itemKey)
    const operationKey = `${proposal.proposalId}:${proposal.proposalVersion}:${proposal.proposalHash}:${approvedItemKeys.join(",")}`
    const idempotencyKey =
      approvalIntent?.operationKey === operationKey
        ? approvalIntent.idempotencyKey
        : crypto.randomUUID()
    if (approvalIntent?.operationKey !== operationKey) {
      setApprovalIntent({ operationKey, idempotencyKey })
    }
    setError(null)
    approveAndStart.mutate(
      {
        draftId: proposal.draftId,
        blueprintVersionId,
        proposalId: proposal.proposalId,
        proposalVersion: proposal.proposalVersion,
        proposalHash: proposal.proposalHash,
        approvedTargetKeys: approvedItemKeys,
        approvalIdempotencyKey: idempotencyKey
      },
      {
        onSuccess: (approvedProposal) => {
          acceptProposal(approvedProposal)
        },
        onError: (failure) => setError(proposalErrorMessage(failure))
      }
    )
  }

  function confirmGeneration() {
    const generationInstruction = instruction.trim()
    if (!generationInstruction) {
      setError("请先填写生成要求。")
      return
    }
    if (
      isEditingCurrentProposal &&
      activeProposal &&
      !instructionChanged &&
      acceptProposal(activeProposal)
    ) {
      approveProposal(activeProposal)
      return
    }

    // 一批字段共用同一条要求，确保字段之间互相呼应。
    const items = targetKeys.map((key) => ({
      targetType: "INITIALIZATION_FIELD" as const,
      targetKey: key,
      generationInstruction
    }))
    setError(null)
    if (isEditingCurrentProposal && activeProposal && draftId) {
      revise.mutate(
        {
          draftId,
          blueprintVersionId,
          proposalId: activeProposal.proposalId,
          proposalVersion: activeProposal.proposalVersion,
          proposalHash: activeProposal.proposalHash,
          items
        },
        {
          onSuccess: (revisedProposal) => {
            if (acceptProposal(revisedProposal)) approveProposal(revisedProposal)
          },
          onError: (failure) => setError(proposalErrorMessage(failure))
        }
      )
      return
    }
    propose.mutate(
      {
        ...(draftId ? { draftId } : {}),
        blueprintVersionId,
        items
      },
      {
        onSuccess: (createdProposal) => {
          if (acceptProposal(createdProposal)) approveProposal(createdProposal)
        },
        onError: (failure) => setError(proposalErrorMessage(failure))
      }
    )
  }

  function applyResult(): boolean {
    if (
      !activeProposal ||
      activeProposal.scopeKind !== "CREATION_DRAFT" ||
      activeProposal.draftId === null ||
      activeProposal.status !== "APPROVED" ||
      !task?.rootResult
    ) {
      setError("生成结果尚未完成，请稍后再填入表单。")
      return false
    }
    // 只接受本次已确认、且当前 Blueprint 真实启用 AI 辅助的初始化字段；其余键一律忽略。
    const confirmedFields = activeProposal.items
      .filter((item) => item.targetType === "INITIALIZATION_FIELD")
      .map((item) =>
        fields.find(
          (field) =>
            field.key === item.targetKey &&
            field.aiAssist === true &&
            CREATION_DRAFT_FIELD_KEYS.has(field.key)
        )
      )
      .filter((field): field is AigcProjectInitializationField => field !== undefined)
    if (confirmedFields.length === 0) {
      setError("本次确认的字段未启用 AI 辅助，无法填入。")
      return false
    }
    try {
      const { applied, rejected } = parseAigcInitializationResults(
        confirmedFields,
        task.rootResult.result
      )
      onApply(applied, {
        targetKeys: applied.map((entry) => entry.key),
        draftId: activeProposal.draftId,
        proposalId: activeProposal.proposalId,
        proposalVersion: activeProposal.proposalVersion,
        proposalHash: activeProposal.proposalHash
      })
      setError(
        rejected.length > 0 ? `${rejected.join("、")} 的值类型不符合字段要求，未填入。` : null
      )
      return true
    } catch (failure) {
      setError(proposalErrorMessage(failure))
      return false
    }
  }

  // 自动模式：挂载后只发起一次生成；提议 → 确认启动沿用手动入口的同一组 API。
  const autoStartedRef = useRef(false)
  const autoAppliedRef = useRef(false)
  const [autoOutcome, setAutoOutcome] = useState<AutoFillOutcome | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: 仅在进入自动模式时触发一次，confirmGeneration 读取当期状态
  useEffect(() => {
    if (!autoRun || autoStartedRef.current) return
    autoStartedRef.current = true
    confirmGeneration()
  }, [autoRun])

  // biome-ignore lint/correctness/useExhaustiveDependencies: applyResult 读取当期提议与任务结果，仅随任务状态推进
  useEffect(() => {
    if (!autoRun || autoAppliedRef.current) return
    if (task?.status === "COMPLETED" && task.rootResult) {
      autoAppliedRef.current = true
      setAutoOutcome(applyResult() ? "done" : "failed")
    }
  }, [autoRun, task?.status, task?.rootResult])

  const autoTaskFailed = task?.status === "FAILED" || task?.status === "CANCELED"
  const autoStatus: AutoFillOutcome | "running" =
    autoOutcome ?? (autoTaskFailed || (error !== null && !generationPending) ? "failed" : "running")

  useEffect(() => {
    if (autoRun && autoStatus !== "running") onAutoSettled?.(autoStatus)
  }, [autoRun, autoStatus, onAutoSettled])

  function retryAutoFill() {
    autoAppliedRef.current = false
    setAutoOutcome(null)
    setError(null)
    confirmGeneration()
  }

  if (autoRun) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 px-3 py-2 text-sm"
      >
        {autoStatus === "running" ? (
          <>
            <LoaderCircle className="size-4 animate-spin text-primary" />
            <span>正在根据资料填写…</span>
            {task ? (
              <span className="text-muted-foreground text-xs">{taskStatusLabel(task.status)}</span>
            ) : null}
          </>
        ) : autoStatus === "done" ? (
          <>
            <Check className="size-4 text-emerald-600" />
            <span>已根据资料填写空白设置，可继续修改。</span>
            {error ? <span className="text-muted-foreground text-xs">{error}</span> : null}
          </>
        ) : (
          <>
            <CircleAlert className="size-4 text-destructive" />
            <span>根据资料填写失败{error ? `：${error}` : "。"}</span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="ml-auto"
              disabled={generationPending}
              onClick={retryAutoFill}
            >
              重试
            </Button>
          </>
        )}
      </div>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles /> AI 补全设置
        </CardTitle>
        <CardDescription>确认后将按当前要求生成内容，完成后可审阅并填入表单。</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error ? (
          <Alert variant="destructive" role="alert">
            <CircleAlert />
            <AlertTitle>AI 补全未完成</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <dl className="grid gap-3 rounded-lg border bg-muted/20 p-4 text-sm">
          <div className="flex flex-wrap gap-2">
            <dt className="font-medium">本次补全：</dt>
            <dd className="flex flex-wrap gap-1">
              {targetFields.map((field) => (
                <Badge key={field.key} variant="outline">
                  {field.label}
                </Badge>
              ))}
            </dd>
          </div>
          <div className="flex flex-wrap gap-2">
            <dt className="font-medium">执行方式：</dt>
            <dd className="text-muted-foreground">我的默认助理 · 内容创作者</dd>
          </div>
          <div className="flex flex-wrap gap-2">
            <dt className="font-medium">费用：</dt>
            <dd className="text-muted-foreground">按实际执行结算</dd>
          </div>
        </dl>

        <div className="flex flex-col gap-1">
          <Label htmlFor={instructionId} className="font-medium text-sm">
            生成要求
          </Label>
          <Textarea
            id={instructionId}
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            placeholder={
              targetFields.length === 1
                ? `说明希望如何生成“${targetFields[0]?.label}”`
                : `说明希望如何生成这 ${targetFields.length} 项内容，它们会一起生成并保持呼应`
            }
            className="min-h-24 font-normal"
            disabled={activeProposal?.status === "APPROVED"}
          />
        </div>

        {activeProposal?.linkedTaskId ? (
          <Alert role="status" aria-live="polite">
            <AlertTitle>生成状态</AlertTitle>
            <AlertDescription>
              {taskQuery.isLoading
                ? "正在读取生成状态…"
                : task
                  ? taskStatusLabel(task.status)
                  : "生成状态暂不可用。"}
            </AlertDescription>
          </Alert>
        ) : null}

        {task?.rootResult ? (
          <Card size="sm">
            <CardHeader>
              <CardTitle>生成结果</CardTitle>
              <CardDescription>请审阅后再填入表单；填入后仍可继续人工修改。</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm">{task.rootResult.result}</p>
            </CardContent>
            <CardFooter className="justify-end">
              <Button type="button" onClick={applyResult}>
                <Check /> 填入表单并用于创建
              </Button>
            </CardFooter>
          </Card>
        ) : null}
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Button type="button" variant="outline" disabled={generationPending} onClick={onCancel}>
          取消
        </Button>
        <Button
          type="button"
          onClick={confirmGeneration}
          disabled={
            generationPending || !instruction.trim() || activeProposal?.status === "APPROVED"
          }
        >
          {generationPending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
          {generationPending
            ? "正在生成…"
            : activeProposal?.status === "APPROVED"
              ? "已确认生成"
              : "确认生成"}
        </Button>
      </CardFooter>
    </Card>
  )
}

export interface NewProjectLauncherProps {
  mode?: "compact" | "full"
  className?: string
  /** 从蓝图卡片预选进入时的蓝图 ID，跳过类型/蓝图选择步骤 */
  preselectedBlueprintId?: number
}

export function NewProjectLauncher({
  mode = "compact",
  className,
  preselectedBlueprintId
}: NewProjectLauncherProps) {
  const router = useRouter()
  const { data: projectAccess } = useEntityAccess("project")
  const { canCreate } = usePermissionGuard(projectAccess)
  const nameId = useId()
  const descriptionId = useId()
  const coverFileId = useId()
  const coverPromptId = useId()
  const referenceDocumentSelectId = useId()
  const newMaterialId = useId()
  const projectDate = new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit" }).format(
    new Date()
  )
  const { data: typePage, isLoading: typesLoading } = useAigcProjectTypes()
  const { data: profilePage, isLoading: profilesLoading } = useAigcBrandProfiles()
  const { data: channelPage, isLoading: channelsLoading } = useAigcChannelSpecs({
    status: "published"
  })
  const materialize = useMaterializeAigcProject()
  const {
    upload: uploadCover,
    uploading: coverUploading,
    progress: coverUploadProgress
  } = useFileUpload({ maxWidth: 1920, maxHeight: 1080, quality: 0.9 })

  const methods = useForm<NewProjectFormValues>({
    resolver: zodResolver(newProjectSchema),
    defaultValues: {
      name: `新项目 · ${projectDate}`,
      projectTypeCode: "",
      structureSource: "CATALOG",
      blueprintVersionId: 0,
      brandProfileId: undefined,
      productionMode: "standard",
      channelCodes: [],
      documents: [],
      coverMode: "AI_GENERATE",
      coverPrompt: "",
      description: "",
      background: "",
      targetAudience: "",
      requirements: [],
      constraints: [],
      keyFacts: [],
      keyMessages: [],
      styleGuidance: "",
      successCriteria: [],
      deliveryRequirements: {},
      locale: "zh-CN",
      additionalContext: ""
    }
  })
  const { control, watch, setValue, getValues, setFocus, handleSubmit, formState } = methods
  const nameEditedRef = useRef(false)
  const sourceResolvedTypeRef = useRef<string | null>(null)
  const [coverIdempotencyKey] = useState(createCoverIdempotencyKey)

  const formValues = watch()
  const projectTypeCode = formValues.projectTypeCode
  const structureSource = formValues.structureSource
  const blueprintVersionId = formValues.blueprintVersionId
  const brandProfileId = formValues.brandProfileId
  const productionMode = formValues.productionMode
  const channelCodes = formValues.channelCodes
  const currentDocuments = formValues.documents
  const coverMode = formValues.coverMode
  const coverUpload = formValues.coverUpload
  const coverPrompt = formValues.coverPrompt
  const [referenceDocumentIds, setReferenceDocumentIds] = useState<number[]>([])
  const [briefDocument, setBriefDocument] = useState<{ id: number; title: string } | null>(null)
  const newMaterialOpen = useBoolean(false)
  const [newMaterialTitle, setNewMaterialTitle] = useState("")
  const [newMaterialContent, setNewMaterialContent] = useState("")
  const [newMaterialError, setNewMaterialError] = useState<string | null>(null)
  const createMaterialDocument = useCreateDocument()
  const [aiSuggestionTargetKeys, setAiSuggestionTargetKeys] = useState<
    AigcProjectInitializationFieldKey[]
  >([])
  const [appliedCreationProposal, setAppliedCreationProposal] =
    useState<AppliedCreationProposal | null>(null)
  const [selectedAssistantProposal, setSelectedAssistantProposal] =
    useState<AssistantBlueprintProposalView | null>(null)
  const [acceptedFrozenProposalKey, setAcceptedFrozenProposalKey] = useState<string | null>(null)
  const [creationProposalError, setCreationProposalError] = useState<string | null>(null)
  const handleAssistantProposalChange = useCallback(
    (proposal: AssistantBlueprintProposalView | null) => {
      const nextKey = proposal ? `${proposal.proposalId}:${proposal.proposalVersion}` : null
      setAcceptedFrozenProposalKey((acceptedKey) => (acceptedKey === nextKey ? acceptedKey : null))
      setSelectedAssistantProposal(proposal)
    },
    []
  )
  const handleUseFrozenContext = useCallback((proposal: AssistantBlueprintProposalView) => {
    setAcceptedFrozenProposalKey(`${proposal.proposalId}:${proposal.proposalVersion}`)
    setSelectedAssistantProposal(proposal)
    setCreationProposalError(null)
  }, [])
  const { data: referenceDocumentList, isLoading: referenceDocumentListLoading } = useDocList()
  const referenceDocumentQueries = useDocuments(referenceDocumentIds)
  /** 已选参考资料的当前精确版本，顺序与选择顺序一致；仍在读取的项不计入。 */
  const referenceVersionIds = referenceDocumentQueries.flatMap((query) =>
    query.data?.currentVersionId ? [query.data.currentVersionId] : []
  )
  const referenceVersionsPending = referenceDocumentQueries.some((query) => query.isPending)

  const allTypes = (typePage?.list ?? []).filter((type) => type.status === "published")
  const types = mode === "compact" ? allTypes.filter((type) => type.quickEntry) : allTypes
  const profiles = (profilePage?.list ?? []).filter(
    (profile) => profile.currentVersionId !== undefined
  )
  const channels = (channelPage?.list ?? []).filter((channel) => channel.status === "published")
  const selectedType = allTypes.find((type) => type.code === projectTypeCode)
  const { data: blueprintPage, isLoading: blueprintsLoading } = useAigcProjectBlueprints(
    {
      projectTypeCode: projectTypeCode || undefined,
      status: "published"
    },
    selectedType !== undefined
  )
  const blueprints = (blueprintPage?.list ?? []).filter(
    (blueprint) => blueprint.projectTypeCode === projectTypeCode
  )
  const selectedBlueprint =
    blueprints.find((blueprint) => blueprint.id === blueprintVersionId) ?? blueprints.at(0)
  const hasPreselectedBlueprint =
    preselectedBlueprintId !== undefined &&
    Number.isFinite(preselectedBlueprintId) &&
    preselectedBlueprintId > 0
  const initializationFields = (
    selectedBlueprint?.effectiveProjectInitialization?.fields ?? []
  ).toSorted((left, right) => (left.orderNo ?? 0) - (right.orderNo ?? 0))
  const aiAssistedInitializationFields = initializationFields.filter(
    (field) => field.aiAssist === true && CREATION_DRAFT_FIELD_KEYS.has(field.key)
  )
  /** 蓝图声明支持 AI 辅助、且当前还没有值的字段；已填写的不纳入，避免覆盖用户内容。 */
  const emptyAiAssistedFieldKeys = aiAssistedInitializationFields
    .filter((field) => !hasAigcInitializationValue(formValues[field.key]))
    .map((field) => field.key)
  const displayedInitializationFields =
    structureSource === "ASSISTANT_GENERATED"
      ? ASSISTANT_INITIALIZATION_FIELDS
      : initializationFields
  const descriptionInitializationField = displayedInitializationFields.find(
    (field) => field.key === "description"
  )
  const advancedInitializationFields = displayedInitializationFields.filter(
    (field) => field.key !== "description"
  )
  const emptyAdvancedAiAssistedFieldKeys = emptyAiAssistedFieldKeys.filter(
    (key) => key !== "description"
  )
  const completedAdvancedFieldCount = advancedInitializationFields.filter((field) =>
    hasAigcInitializationValue(formValues[field.key])
  ).length
  const missingRequiredAdvancedFieldCount = advancedInitializationFields.filter(
    (field) => field.required && !hasAigcInitializationValue(formValues[field.key])
  ).length
  const referenceDocumentSpec = selectedBlueprint?.effectiveProjectInitialization?.documents?.find(
    (document) => document.referenceType === "EXTERNAL_REFERENCE"
  )
  const briefDocumentSpec =
    structureSource === "CATALOG"
      ? selectedBlueprint?.effectiveProjectInitialization?.documents?.find(
          (document) => document.referenceType === "PROJECT_DOCUMENT"
        )
      : undefined
  const referenceFieldKey =
    structureSource === "ASSISTANT_GENERATED"
      ? ASSISTANT_REFERENCE_FIELD_KEY
      : referenceDocumentSpec?.key
  const referenceMaxCount =
    structureSource === "ASSISTANT_GENERATED"
      ? DEFAULT_REFERENCE_MAX_COUNT
      : (referenceDocumentSpec?.maxCount ?? DEFAULT_REFERENCE_MAX_COUNT)
  const launcherDocuments = buildLauncherDocuments({
    referenceFieldKey,
    referenceMaxCount,
    referenceVersionIds,
    briefFieldKey: briefDocumentSpec?.key,
    briefDocumentId: briefDocument?.id
  })
  const launcherDocumentsSignature = JSON.stringify(launcherDocuments)
  /** 实际提交的资料文档；读取补全资料与提交 documents 用同一份。 */
  const documentMaterialSources: Omit<MaterialSources, "brandProfileVersionId"> = {
    documentVersionIds: launcherDocuments.flatMap((document) =>
      document.documentVersionId === undefined ? [] : [document.documentVersionId]
    ),
    documentIds: launcherDocuments.flatMap((document) =>
      document.documentId === undefined ? [] : [document.documentId]
    )
  }
  const referenceSlotsLeft = referenceFieldKey
    ? Math.max(0, referenceMaxCount - referenceDocumentIds.length)
    : 0
  const briefSlotAvailable = briefDocumentSpec !== undefined && briefDocument === null
  const canCreateMaterial = briefSlotAvailable || referenceSlotsLeft > 0

  // biome-ignore lint/correctness/useExhaustiveDependencies: 以签名作为 documents 变化信号，避免每次渲染重建数组导致循环写入
  useEffect(() => {
    setValue("documents", launcherDocuments)
  }, [launcherDocumentsSignature, setValue])

  const slotTemplates = selectedBlueprint?.slotTemplateSpec?.slotTemplates ?? []
  const slotLabelByKey = new Map(
    slotTemplates.map((template) => [
      template.templateKey,
      (template.displayNamePattern && stripSlotNamePattern(template.displayNamePattern)) ||
        template.templateKey
    ])
  )
  const blueprintActions = parseBlueprintActions(selectedBlueprint?.actionSpec)

  // 从蓝图卡片预选进入时，全量查询蓝图反查其所属项目类型，自动选中类型和蓝图两级。
  const { data: preselectedBlueprintPage } = useAigcProjectBlueprints(
    { status: "published" },
    preselectedBlueprintId !== undefined && !projectTypeCode
  )
  useEffect(() => {
    if (!preselectedBlueprintId || projectTypeCode) return
    const target = preselectedBlueprintPage?.list.find(
      (blueprint) => blueprint.id === preselectedBlueprintId
    )
    if (!target) return
    let type: AigcProjectType | undefined
    for (const item of allTypes) {
      if (item.code === target.projectTypeCode) {
        type = item
        break
      }
    }
    setValue("projectTypeCode", target.projectTypeCode)
    setValue("structureSource", "CATALOG")
    setValue("blueprintVersionId", target.id)
    setValue("productionMode", target.productionMode)
    setValue("channelCodes", type?.defaultChannels ?? [])
    if (!nameEditedRef.current) setValue("name", `${target.name} · ${projectDate}`)
  }, [
    allTypes,
    preselectedBlueprintId,
    preselectedBlueprintPage,
    projectDate,
    projectTypeCode,
    setValue
  ])

  useEffect(() => {
    if (!selectedType || blueprintsLoading || sourceResolvedTypeRef.current === selectedType.code) {
      return
    }
    sourceResolvedTypeRef.current = selectedType.code
    if (blueprints.length === 0) {
      setValue("structureSource", "ASSISTANT_GENERATED")
      setValue("blueprintVersionId", 0)
      return
    }
    setValue("structureSource", "CATALOG")
    if (!blueprints.some((blueprint) => blueprint.id === blueprintVersionId)) {
      const defaultBlueprint = blueprints[0]
      setValue("blueprintVersionId", defaultBlueprint?.id ?? 0)
      if (defaultBlueprint) setValue("productionMode", defaultBlueprint.productionMode)
    }
  }, [blueprintVersionId, blueprints, blueprintsLoading, selectedType, setValue])

  // biome-ignore lint/correctness/useExhaustiveDependencies: blueprint id 是重置触发器，删掉则切换模板后残留旧建议
  useEffect(() => {
    setAiSuggestionTargetKeys([])
    setAppliedCreationProposal(null)
    setCreationProposalError(null)
  }, [selectedBlueprint?.id])

  function handleTypeChange(code: AigcProjectTypeCode) {
    const type = allTypes.find((item) => item.code === code)
    sourceResolvedTypeRef.current = null
    handleAssistantProposalChange(null)
    setValue("projectTypeCode", code)
    setValue("productionMode", type?.defaultProductionMode ?? "standard")
    setValue("channelCodes", type?.defaultChannels ?? [])
    setValue("blueprintVersionId", 0)
    if (!nameEditedRef.current && type) setValue("name", `${type.name} · ${projectDate}`)
  }

  function handleCoverModeChange(value: "UPLOAD" | "AI_GENERATE") {
    setValue("coverMode", value)
    if (value === "AI_GENERATE") {
      setValue("coverUpload", undefined)
    }
  }

  async function handleCoverFile(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith("image/")) return
    const result = await uploadCover(file)
    setValue("coverUpload", { fileId: result.fileId, url: result.url, name: result.name })
  }

  function applyCreationDraftSuggestion(
    values: AigcInitializationResultEntry[],
    proposal: AppliedCreationProposal
  ) {
    for (const entry of values) {
      setValue(entry.key, entry.value, { shouldDirty: true, shouldValidate: true })
    }
    setAppliedCreationProposal(proposal)
    setCreationProposalError(null)
  }

  const selectedProfile = profiles.find((profile) => profile.id === brandProfileId)
  const brandVersionId = selectedProfile?.currentVersionId
  const { data: brandVersions } = useAigcBrandVersions(selectedProfile?.id ?? null)
  const brandRules = brandVersions?.find((version) => version.id === brandVersionId)?.rules
  // 风格片段按分类查询全部共享与同类型片段，本地过滤不属于当前类型的片段并排序
  const { data: styleSnippetPage } = useAigcSnippets({ category: STYLE_SNIPPET_CATEGORY })
  const styleSnippets = visibleStyleSnippets(styleSnippetPage?.list ?? [], projectTypeCode)
  const styleSnippetSignature = styleSnippets.map((snippet) => snippet.id).join(",")
  /** 用户手动改过的下拉项（`字段键.下拉键`）；品牌默认值不再覆盖这些项。 */
  const touchedSelectKeysRef = useRef(new Set<string>())
  /** 声明了 validation.selects 的字段由下拉默认值与品牌规则填写，不交给 AI 自动补全。 */
  const selectFieldKeys = new Set(
    initializationFields
      .filter((field) => parseInitializationSelects(field).length > 0)
      .map((field) => field.key)
  )
  const deliverySelects = parseInitializationSelects(
    initializationFields.find((field) => field.key === "deliveryRequirements") ?? {}
  )

  // 下拉默认值：品牌 rules[brandRuleKey] 优先，其次模板 default（风格下拉的 default 是片段内置编码），否则留空；用户改过的项保持不变。
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliverySelects 与 styleSnippets 每次渲染重建，以蓝图 id、片段 id 签名作为其变化信号
  useEffect(() => {
    if (structureSource !== "CATALOG" || deliverySelects.length === 0) return
    const current = toRecordValue(getValues("deliveryRequirements"))
    const next: Record<string, unknown> = { ...current }
    let changed = false
    for (const select of deliverySelects) {
      if (touchedSelectKeysRef.current.has(`deliveryRequirements.${select.key}`)) continue
      const brandValue = select.brandRuleKey ? brandRules?.[select.brandRuleKey] : undefined
      // 风格下拉按内置编码匹配片段（存为数字，与手动选择一致）；未声明或未命中时不使用风格
      const fallbackValue =
        select.source === "STYLE_SNIPPET"
          ? pickDefaultStyleSnippetId(styleSnippets, select.default)
          : select.default
      const value =
        typeof brandValue === "number" || typeof brandValue === "string"
          ? brandValue
          : next[select.key] === undefined
            ? fallbackValue
            : undefined
      if (value !== undefined && next[select.key] !== value) {
        next[select.key] = value
        changed = true
      }
    }
    if (changed) setValue("deliveryRequirements", next, { shouldValidate: true })
  }, [
    selectedBlueprint?.id,
    brandRules,
    structureSource,
    styleSnippetSignature,
    getValues,
    setValue
  ])

  // 资料来源（品牌版本 / 资料文档 / 项目简介）任一变化后防抖触发一次补全空白 AI 字段。
  // 同一（模板, 品牌版本, 文档集合, 简介内容 hash）组合只自动触发一次；补全只写入仍为空的字段。
  const briefOpen = useBoolean(false)
  const [autoFill, setAutoFill] = useState<{
    triggerKey: string
    targetKeys: AigcProjectInitializationFieldKey[]
    instruction: string
  } | null>(null)
  const [autoFillStatus, setAutoFillStatus] = useState<"running" | "done" | "failed" | null>(null)
  const lastAutoFillKeyRef = useRef<string | null>(null)
  const autoFillRunSeqRef = useRef(0)
  /** 补全写入了项目简介时置位：由此引起的 key 变化不再触发新一轮补全。 */
  const skipNextAutoFillTriggerRef = useRef(false)
  /** 提交时先运行补全：补全结束后自动继续提交。 */
  const [submitAfterAutoFill, setSubmitAfterAutoFill] = useState(false)
  const materialSources: MaterialSources = {
    ...documentMaterialSources,
    brandProfileVersionId: brandVersionId
  }
  const hasAnySource = hasAnyMaterialSource(materialSources, formValues.description)
  const autoFillEligible =
    canCreate && structureSource === "CATALOG" && selectedBlueprint !== undefined
  const autoFillComboKey =
    autoFillEligible && selectedBlueprint && !referenceVersionsPending
      ? autoFillTriggerKey({
          ...materialSources,
          blueprintId: selectedBlueprint.id,
          description: formValues.description
        })
      : null
  const autoFillCandidateKeys = emptyAiAssistedFieldKeys.filter((key) => !selectFieldKeys.has(key))
  const canRunAutoFill =
    autoFillComboKey !== null && autoFillCandidateKeys.length > 0 && autoFillStatus !== "running"

  /**
   * 按当前候选字段与资料启动一次补全；force 为显式「一键补全」或提交前补全，忽略组合已补全的记录。
   * 返回是否真正启动；没有可补全的空字段时只记录组合，不清除上一轮的结果提示。
   */
  function startAutoFill(comboKey: string, force: boolean): boolean {
    if (!force && lastAutoFillKeyRef.current === comboKey) return false
    lastAutoFillKeyRef.current = comboKey
    if (autoFillCandidateKeys.length === 0) return false
    autoFillRunSeqRef.current += 1
    setAutoFill({
      triggerKey: `${comboKey}#${autoFillRunSeqRef.current}`,
      targetKeys: autoFillCandidateKeys,
      instruction: buildCreationDraftInstruction(autoFillCandidateKeys)
    })
    setAutoFillStatus("running")
    return true
  }

  // 切换为助理规划、无创建权限或无模板时清理补全状态。
  useEffect(() => {
    if (autoFillEligible) return
    setAutoFill(null)
    setAutoFillStatus(null)
    setSubmitAfterAutoFill(false)
  }, [autoFillEligible])

  // biome-ignore lint/correctness/useExhaustiveDependencies: 仅随资料组合与补全状态变化调度，候选字段与指令取触发时刻的值
  useEffect(() => {
    if (autoFillComboKey === null) return
    if (skipNextAutoFillTriggerRef.current) {
      skipNextAutoFillTriggerRef.current = false
      lastAutoFillKeyRef.current = autoFillComboKey
      return
    }
    // 补全进行中先不调度；结束后本 effect 随状态变化重新执行，再按最新组合防抖触发。
    if (autoFillStatus === "running" || lastAutoFillKeyRef.current === autoFillComboKey) return
    const timer = setTimeout(() => startAutoFill(autoFillComboKey, false), AUTO_FILL_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [autoFillComboKey, autoFillStatus])

  function handleManualAutoFill() {
    if (autoFillComboKey === null || !hasAnySource) return
    startAutoFill(autoFillComboKey, true)
  }

  const handleAutoFillSettled = useCallback(
    (status: "done" | "failed") => {
      setAutoFillStatus(status)
      if (status === "done") briefOpen.onTrue()
    },
    [briefOpen.onTrue]
  )

  // 提交前补全结束：成功则自动继续提交（仍缺必填项时由提交逻辑指向字段），失败则提示。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在补全状态推进时续提交，提交函数读取当期表单值
  useEffect(() => {
    if (!submitAfterAutoFill || autoFillStatus === "running") return
    setSubmitAfterAutoFill(false)
    if (autoFillStatus === "done") {
      void handleSubmit((values) => submitProject(values, false))()
    } else if (autoFillStatus === "failed") {
      setCreationProposalError("根据资料自动补全失败，请在上方重试或手动填写必填项后再创建。")
    }
  }, [submitAfterAutoFill, autoFillStatus])

  /** 自动补全只写入仍为空的字段，绝不覆盖用户在生成期间的编辑。 */
  function applyAutoFillSuggestion(
    values: AigcInitializationResultEntry[],
    proposal: AppliedCreationProposal
  ) {
    const current = getValues()
    const freshValues = values.filter((entry) => !hasAigcInitializationValue(current[entry.key]))
    if (freshValues.length === 0) return
    if (freshValues.some((entry) => entry.key === "description")) {
      skipNextAutoFillTriggerRef.current = true
    }
    applyCreationDraftSuggestion(freshValues, {
      ...proposal,
      targetKeys: freshValues.map((entry) => entry.key)
    })
  }

  function buildCreationDraftInstruction(targetKeys: AigcProjectInitializationFieldKey[]): string {
    const targetLabels = targetKeys.map(
      (key) => aiAssistedInitializationFields.find((field) => field.key === key)?.label ?? key
    )
    const currentDescription = formValues.description?.trim()
    if (targetKeys.length === 1 && targetKeys[0] === "description" && currentDescription) {
      return `请优化以下项目简介，保留原有事实与核心意图，使表达更清晰、具体且便于后续内容生产。不要添加未经提供的事实。\n\n原文：${currentDescription}`
    }

    const contextLines = [
      selectedType ? `项目类型：${getProjectTypeConfig(selectedType).label}` : null,
      selectedBlueprint ? `项目模板：${selectedBlueprint.name}` : null,
      selectedProfile ? `品牌 / IP：${selectedProfile.name}` : null,
      buildMaterialsInstructionLine(materialSources),
      channelCodes.length > 0 ? `投放渠道：${channelCodes.map(getChannelLabel).join("、")}` : null,
      currentDescription ? `项目简介：${currentDescription}` : null
    ].filter((line): line is string => line !== null)

    return `请基于以下项目上下文生成“${targetLabels.join("、")}”。字段之间保持一致，内容具体可执行，不要虚构未提供的品牌事实；无法确定的信息请保守表达。\n\n${contextLines.join("\n")}`
  }

  const assistantDocuments = currentDocuments.flatMap<AssistantBlueprintCreationDocument>(
    (document) => {
      const contextNote = document.contextNote?.trim() || null
      if (document.documentVersionId && !document.documentId) {
        return [
          {
            fieldKey: document.fieldKey.trim(),
            documentVersionId: document.documentVersionId,
            contextNote
          }
        ]
      }
      if (document.documentId && !document.documentVersionId) {
        return [
          {
            fieldKey: document.fieldKey.trim(),
            documentId: document.documentId,
            contextNote
          }
        ]
      }
      return []
    }
  )
  const derivedProjectName = deriveProjectNameFromDescription(formValues.description)
  const effectiveProjectName = formValues.name.trim() || derivedProjectName
  const assistantCreationContext: AssistantBlueprintCreationContext = {
    name: effectiveProjectName,
    projectSpecification: {
      projectTypeCode,
      productionMode,
      channelCodes: channelCodes.map((code) => code.trim()),
      description: formValues.description?.trim() || null,
      background: formValues.background?.trim() || null,
      targetAudience: formValues.targetAudience?.trim() || null,
      requirements: formValues.requirements.map((item) => item.trim()),
      constraints: formValues.constraints.map((item) => item.trim()),
      keyFacts: formValues.keyFacts.map((item) => item.trim()),
      keyMessages: formValues.keyMessages.map((item) => item.trim()),
      styleGuidance: formValues.styleGuidance?.trim() || null,
      successCriteria: formValues.successCriteria.map((item) => item.trim()),
      deliveryRequirements: formValues.deliveryRequirements,
      locale: formValues.locale?.trim() || null,
      additionalContext: formValues.additionalContext?.trim() || null
    },
    brandProfileVersionIds: selectedProfile?.currentVersionId
      ? [selectedProfile.currentVersionId]
      : [],
    documents: assistantDocuments,
    coverMode,
    coverFileId: coverMode === "UPLOAD" ? (coverUpload?.fileId ?? null) : null,
    coverPrompt: coverMode === "AI_GENERATE" ? coverPrompt?.trim() || null : null,
    coverIdempotencyKey: coverMode === "AI_GENERATE" ? coverIdempotencyKey : null
  }
  const selectedAssistantProposalKey = selectedAssistantProposal
    ? `${selectedAssistantProposal.proposalId}:${selectedAssistantProposal.proposalVersion}`
    : null
  const assistantContextMatchesProposal =
    selectedAssistantProposal !== null &&
    (assistantBlueprintCreationContextFingerprint(selectedAssistantProposal.creationContext) ===
      assistantBlueprintCreationContextFingerprint(assistantCreationContext) ||
      (acceptedFrozenProposalKey !== null &&
        acceptedFrozenProposalKey === selectedAssistantProposalKey))
  const assistantPlanningBlockReason =
    structureSource !== "ASSISTANT_GENERATED"
      ? null
      : !formValues.description?.trim()
        ? "请先填写项目目标。"
        : formValues.requirements.length === 0
          ? "请至少填写一项内容要求。"
          : referenceVersionsPending
            ? "正在读取参考资料当前精确版本，请稍候。"
            : coverMode === "UPLOAD" && !coverUpload
              ? "请先上传项目封面。"
              : null
  const assistantMaterializeBlockReason =
    structureSource !== "ASSISTANT_GENERATED"
      ? null
      : assistantPlanningBlockReason
        ? assistantPlanningBlockReason
        : !selectedAssistantProposal
          ? "请先由 Assistant 完成项目结构规划。"
          : selectedAssistantProposal.status !== "CONFIRMED"
            ? `当前 Proposal 状态为“${selectedAssistantProposal.status}”，请先确认结构。`
            : !selectedAssistantProposal.proposalHash
              ? "当前 Proposal 尚未签发有效 hash，不能创建项目。"
              : !assistantContextMatchesProposal
                ? "创建上下文已变化，请重新规划或明确采用当前 Proposal 的冻结上下文。"
                : null

  /** 创建成功后进入项目工作台并自动开启一键生成（按依赖分批推进）。 */
  function openCreatedProject(projectId: number) {
    router.push(`${paths.studio.project(projectId)}?${AUTOSTART_QUERY_KEY}=${AUTOSTART_GENERATE}`)
  }

  function onSubmit(values: NewProjectFormValues) {
    submitProject(values, true)
  }

  /** allowAutoFill 为 false 表示补全后的续提交，不再重复补全。 */
  function submitProject(values: NewProjectFormValues, allowAutoFill: boolean) {
    if (!canCreate || !selectedType || coverUploading) return

    if (values.structureSource === "ASSISTANT_GENERATED") {
      if (
        assistantMaterializeBlockReason ||
        !selectedAssistantProposal ||
        selectedAssistantProposal.status !== "CONFIRMED" ||
        !selectedAssistantProposal.proposalHash
      ) {
        setCreationProposalError(
          assistantMaterializeBlockReason ?? "当前 Assistant Blueprint Proposal 不能用于创建项目。"
        )
        return
      }
      setCreationProposalError(null)
      materialize.mutate(
        {
          sourceType: "ASSISTANT_GENERATED",
          assistantProposal: {
            proposalId: selectedAssistantProposal.proposalId,
            proposalVersion: selectedAssistantProposal.proposalVersion,
            proposalHash: selectedAssistantProposal.proposalHash
          }
        },
        {
          onSuccess: (result) => openCreatedProject(result.project.id),
          onError: (failure) => setCreationProposalError(proposalErrorMessage(failure))
        }
      )
      return
    }

    if (!selectedBlueprint) {
      setCreationProposalError("请选择已发布的项目模板。")
      return
    }
    // 必填项为空且有资料可用时，先自动补全再继续提交；补全后仍为空则指向该字段。
    const missingRequiredFields = initializationFields.filter(
      (field) => field.required === true && !hasAigcInitializationValue(values[field.key])
    )
    const decision = decideSubmitAutoFill({
      missingRequiredKeys: missingRequiredFields.map((field) => field.key),
      fillableKeys: autoFillCandidateKeys,
      hasAnySource: hasAnyMaterialSource(materialSources, values.description),
      autoFillRunning: autoFillStatus === "running",
      filledForCurrentSources:
        !allowAutoFill ||
        (autoFillStatus === "done" && lastAutoFillKeyRef.current === autoFillComboKey)
    })
    if (decision.kind === "wait") {
      setCreationProposalError(null)
      setSubmitAfterAutoFill(true)
      return
    }
    if (decision.kind === "autofill") {
      if (autoFillComboKey !== null && startAutoFill(autoFillComboKey, true)) {
        setCreationProposalError(null)
        setSubmitAfterAutoFill(true)
        return
      }
    }
    if (decision.kind === "missing" || decision.kind === "autofill") {
      const missingLabels = missingRequiredFields.map((field) => field.label)
      const firstMissing = missingRequiredFields[0]
      if (firstMissing && firstMissing.key !== "description") briefOpen.onTrue()
      setCreationProposalError(
        `资料中未找到以下必填项，请补填后再创建：${missingLabels.join("、")}。`
      )
      if (firstMissing) setTimeout(() => setFocus(firstMissing.key), 0)
      return
    }
    const emptyAppliedKey = appliedCreationProposal?.targetKeys.find(
      (key) => !hasAigcInitializationValue(values[key])
    )
    if (emptyAppliedKey) {
      setCreationProposalError(
        `已确认的初始化字段“${
          initializationFields.find((field) => field.key === emptyAppliedKey)?.label ??
          emptyAppliedKey
        }”当前没有值。请填入或取消本次 AI 建议后再创建。`
      )
      return
    }
    const approvedCreationProposal = appliedCreationProposal
      ? {
          draftId: appliedCreationProposal.draftId,
          proposalId: appliedCreationProposal.proposalId,
          proposalVersion: appliedCreationProposal.proposalVersion,
          proposalHash: appliedCreationProposal.proposalHash
        }
      : undefined
    setCreationProposalError(null)
    materialize.mutate(
      {
        sourceType: "CATALOG",
        catalog: {
          projectTypeCode: selectedType.code,
          name: values.name.trim() || deriveProjectNameFromDescription(values.description),
          description: values.description?.trim() || undefined,
          background: values.background?.trim() || undefined,
          targetAudience: values.targetAudience?.trim() || undefined,
          requirements: values.requirements,
          constraints: values.constraints,
          keyFacts: values.keyFacts,
          keyMessages: values.keyMessages,
          styleGuidance: values.styleGuidance?.trim() || undefined,
          successCriteria: values.successCriteria,
          deliveryRequirements: values.deliveryRequirements,
          locale: values.locale?.trim() || undefined,
          additionalContext: values.additionalContext?.trim() || undefined,
          blueprintVersionId: selectedBlueprint.id,
          brandProfileVersionIds: selectedProfile?.currentVersionId
            ? [selectedProfile.currentVersionId]
            : [],
          channelSpecVersionIds: channels
            .filter((channel) => values.channelCodes.includes(channel.code))
            .map((channel) => channel.id),
          documents: assistantDocuments,
          productionMode: values.productionMode,
          slotOverrides: [],
          approvedCreationProposal,
          coverMode: values.coverMode,
          ...(values.coverMode === "UPLOAD" && values.coverUpload
            ? { coverFileId: values.coverUpload.fileId }
            : {}),
          ...(values.coverMode === "AI_GENERATE"
            ? {
                coverPrompt: values.coverPrompt?.trim() || undefined,
                coverIdempotencyKey
              }
            : {})
        }
      },
      {
        onSuccess: (result) => openCreatedProject(result.project.id),
        onError: (failure) => setCreationProposalError(proposalErrorMessage(failure))
      }
    )
  }

  function addReferenceDocument(id: number) {
    setReferenceDocumentIds((ids) =>
      ids.includes(id) || ids.length >= referenceMaxCount ? ids : [...ids, id]
    )
  }

  function removeReferenceDocument(id: number) {
    setReferenceDocumentIds((ids) => ids.filter((item) => item !== id))
  }

  function handleNewMaterialOpenChange(open: boolean) {
    newMaterialOpen.setValue(open)
    if (!open) {
      setNewMaterialTitle("")
      setNewMaterialContent("")
      setNewMaterialError(null)
    }
  }

  /** 就地新建项目资料：brief 可用时作为 brief，否则在拿到版本 id 时作为参考资料。 */
  function handleCreateMaterial() {
    const title = newMaterialTitle.trim()
    if (!title) {
      setNewMaterialError("请输入资料标题。")
      return
    }
    if (!canCreateMaterial) return
    setNewMaterialError(null)
    createMaterialDocument.mutate(
      { title, docType: "project", content: newMaterialContent.trim() || undefined },
      {
        onSuccess: (created) => {
          const createdId = created.id
          if (createdId === null) {
            setNewMaterialError("资料已创建，但未返回文档身份，请在已有文档中选择。")
            return
          }
          const slot = resolveCreatedDocumentSlot({
            briefAvailable: briefSlotAvailable,
            referencesAvailable: referenceSlotsLeft > 0,
            createdVersionId: created.currentVersionId
          })
          if (slot === null) {
            setNewMaterialError(
              "资料已创建，但未返回当前版本，无法作为参考资料；可稍后在已有文档中选择。"
            )
            return
          }
          if (slot === "brief") {
            setBriefDocument({ id: createdId, title: created.title ?? title })
          } else {
            addReferenceDocument(createdId)
          }
          handleNewMaterialOpenChange(false)
        },
        onError: (failure) => setNewMaterialError(proposalErrorMessage(failure))
      }
    )
  }

  function renderInitializationField(initializationField: AigcProjectInitializationField) {
    const fieldId = `${descriptionId}-${initializationField.key}`
    const hasValue = hasAigcInitializationValue(formValues[initializationField.key])
    const selects = parseInitializationSelects(initializationField)
    const missingAfterAutoFill =
      autoFillStatus === "done" && initializationField.required === true && !hasValue
    return (
      <div key={initializationField.key} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={fieldId} className="font-medium text-sm">
            {initializationField.label}
            {initializationField.required ? <span className="text-destructive"> *</span> : null}
          </label>
          {initializationField.aiAssist === true &&
          CREATION_DRAFT_FIELD_KEYS.has(initializationField.key) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAiSuggestionTargetKeys([initializationField.key])}
            >
              <Sparkles />
              {initializationField.key === "description" && hasValue ? "AI 优化" : "AI 建议"}
            </Button>
          ) : null}
        </div>
        <Controller
          name={initializationField.key}
          control={control}
          render={({ field }) => {
            const rawValue: unknown = field.value
            if (selects.length > 0) {
              const record = toRecordValue(rawValue)
              return (
                <div className="grid gap-3 sm:grid-cols-2">
                  {selects.map((select, index) => {
                    const options =
                      select.source === "STYLE_SNIPPET"
                        ? [
                            { value: NO_STYLE_SNIPPET, label: "不使用风格" },
                            ...styleSnippets.map((snippet) => ({
                              value: String(snippet.id),
                              label: snippet.name
                            }))
                          ]
                        : select.options
                    const value = selectValueOf(select, record)
                    const selectedLabel =
                      options.find((option) => option.value === value)?.label ??
                      (value && select.source === "STYLE_SNIPPET" ? `风格 #${value}` : "请选择")
                    return (
                      <div key={select.key} className="flex flex-col gap-1">
                        <span className="text-muted-foreground text-xs">{select.label}</span>
                        <Select
                          value={value}
                          onValueChange={(next) => {
                            if (next === null) return
                            touchedSelectKeysRef.current.add(
                              `${initializationField.key}.${select.key}`
                            )
                            const nextRecord: Record<string, unknown> = { ...record }
                            if (select.source === "STYLE_SNIPPET") {
                              nextRecord[select.key] =
                                next === NO_STYLE_SNIPPET ? null : Number(next)
                            } else {
                              nextRecord[select.key] = next
                            }
                            field.onChange(nextRecord)
                          }}
                        >
                          <SelectTrigger
                            id={index === 0 ? fieldId : `${fieldId}-${select.key}`}
                            className="w-full"
                            onBlur={field.onBlur}
                          >
                            <SelectValue>{selectedLabel}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {options.map((option) => (
                                <SelectItem key={option.value} value={option.value}>
                                  {option.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </div>
                    )
                  })}
                </div>
              )
            }
            const displayValue = Array.isArray(rawValue)
              ? rawValue.join("\n")
              : initializationField.key === "deliveryRequirements"
                ? JSON.stringify(rawValue ?? {}, null, 2)
                : typeof rawValue === "string"
                  ? rawValue
                  : ""
            return (
              <Textarea
                id={fieldId}
                required={initializationField.required}
                aria-invalid={missingAfterAutoFill || undefined}
                placeholder={initializationField.description}
                className="min-h-24 resize-y"
                name={field.name}
                onBlur={field.onBlur}
                ref={field.ref}
                value={displayValue}
                onChange={(event) => {
                  const nextValue = event.target.value
                  if (initializationField.valueType === "STRING_LIST") {
                    field.onChange(
                      nextValue
                        .split("\n")
                        .map((item) => item.trim())
                        .filter(Boolean)
                    )
                    return
                  }
                  if (initializationField.key === "deliveryRequirements") {
                    try {
                      const parsed: unknown = JSON.parse(nextValue)
                      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                        field.onChange(parsed)
                      }
                    } catch {
                      // JSON 输入未完成时保留上一次合法值
                    }
                    return
                  }
                  field.onChange(nextValue)
                }}
              />
            )
          }}
        />
        {missingAfterAutoFill ? (
          <p className="text-destructive text-xs">资料中未找到，请补填</p>
        ) : null}
      </div>
    )
  }

  return (
    <GlassCard glow="violet" className={className}>
      <GlassCardBody className="flex flex-col gap-6 p-5 sm:p-7">
        <h2 className="font-semibold text-xl">新建项目</h2>

        <form
          className="flex flex-col gap-6"
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          autoComplete="off"
        >
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="flex flex-col gap-2 sm:w-[30%]">
              <span className="font-medium text-sm">
                项目封面 <span className="text-destructive">*</span>
              </span>
              <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-dashed bg-muted/30">
                {coverMode === "UPLOAD" && coverUpload ? (
                  <>
                    {/* biome-ignore lint/performance/noImgElement: 上传结果 URL 为即时预览地址 */}
                    <img
                      src={coverUpload.url}
                      alt="项目封面预览"
                      className="size-full object-cover"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="移除已上传封面"
                      className="absolute top-1 right-1 bg-background/80"
                      onClick={() => setValue("coverUpload", undefined)}
                    >
                      <X />
                    </Button>
                  </>
                ) : coverMode === "UPLOAD" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    nativeButton={false}
                    // biome-ignore lint/a11y/noLabelWithoutControl: Button 通过 render 渲染为 label，触发文件选择
                    render={<label htmlFor={coverFileId} />}
                    className="flex size-full cursor-pointer flex-col items-center justify-center gap-1 rounded-none text-muted-foreground"
                    disabled={coverUploading}
                  >
                    <ImageIcon />
                    <span className="text-xs">点击上传</span>
                  </Button>
                ) : (
                  <div className="flex flex-col items-center gap-1 text-muted-foreground">
                    <Sparkles />
                    <span className="text-xs">AI 生成</span>
                  </div>
                )}
                <Input
                  id={coverFileId}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={coverUploading}
                  onChange={(event) => {
                    void handleCoverFile(event.target.files?.[0])
                    event.target.value = ""
                  }}
                />
              </div>
              <ToggleGroup
                value={[coverMode]}
                onValueChange={(values: string[]) => {
                  const next = values.at(-1)
                  if (next === "UPLOAD" || next === "AI_GENERATE") handleCoverModeChange(next)
                }}
                variant="outline"
                size="sm"
                className="flex w-full"
              >
                <ToggleGroupItem value="UPLOAD" aria-label="上传封面" className="flex-1">
                  <Upload />
                </ToggleGroupItem>
                <ToggleGroupItem value="AI_GENERATE" aria-label="AI 生成封面" className="flex-1">
                  <Sparkles />
                </ToggleGroupItem>
              </ToggleGroup>
              {coverUploading ? (
                <div className="flex w-full items-center gap-2 text-muted-foreground text-xs">
                  <Progress value={coverUploadProgress} className="flex-1" />
                  {coverUploadProgress}%
                </div>
              ) : null}
            </div>

            <div className="flex flex-1 flex-col gap-2">
              <label htmlFor={nameId} className="font-medium text-sm">
                项目名称 <span className="text-destructive">*</span>
              </label>
              <Controller
                name="name"
                control={control}
                render={({ field, fieldState: { error } }) => (
                  <>
                    <Input
                      id={nameId}
                      maxLength={200}
                      aria-invalid={!!error}
                      placeholder={derivedProjectName || "输入项目名称"}
                      {...field}
                      onChange={(event) => {
                        nameEditedRef.current = true
                        field.onChange(event)
                      }}
                    />
                    {error ? <p className="text-destructive text-xs">{error.message}</p> : null}
                  </>
                )}
              />
              {coverMode === "AI_GENERATE" ? (
                <div className="flex flex-1 flex-col gap-1">
                  <Label
                    htmlFor={coverPromptId}
                    className="font-normal text-muted-foreground text-xs"
                  >
                    封面描述（可选）
                  </Label>
                  <Textarea
                    id={coverPromptId}
                    value={coverPrompt}
                    onChange={(event) => setValue("coverPrompt", event.target.value)}
                    placeholder="例如：电影感、暖色调、突出主角与城市夜景"
                    className="min-h-16 resize-y"
                  />
                </div>
              ) : null}
            </div>
          </div>

          {hasPreselectedBlueprint ? (
            <div className="flex flex-col gap-3 rounded-xl border bg-muted/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-sm">已选项目方案</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => router.replace("/studio/projects/new")}
                >
                  更换模板
                </Button>
              </div>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground text-xs">项目类型</dt>
                  <dd className="mt-1 font-medium">
                    {selectedType ? getProjectTypeConfig(selectedType).label : "正在加载…"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-xs">项目结构来源</dt>
                  <dd className="mt-1 font-medium">使用项目模板</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-xs">项目模板</dt>
                  <dd className="mt-1 font-medium">{selectedBlueprint?.name ?? "正在加载…"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-xs">生产模式</dt>
                  <dd className="mt-1 font-medium">{PRODUCTION_MODE_LABELS[productionMode]}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <span className="font-medium text-sm">
                项目类型 <span className="text-destructive">*</span>
              </span>
              <ProjectTypePicker
                types={types}
                value={projectTypeCode || undefined}
                onChange={handleTypeChange}
              />
              {typesLoading ? (
                <p className="text-muted-foreground text-sm">正在加载项目类型…</p>
              ) : null}
              {formState.errors.projectTypeCode ? (
                <p className="text-destructive text-xs">
                  {formState.errors.projectTypeCode.message}
                </p>
              ) : null}
            </div>
          )}

          {selectedType && !hasPreselectedBlueprint ? (
            <div className="flex flex-col gap-3">
              <span className="font-medium text-sm">
                项目结构来源 <span className="text-destructive">*</span>
              </span>
              <ToggleGroup
                value={[structureSource]}
                onValueChange={(values: string[]) => {
                  const next = values.at(-1)
                  if (next !== "CATALOG" && next !== "ASSISTANT_GENERATED") return
                  setValue("structureSource", next, { shouldValidate: true })
                  setCreationProposalError(null)
                  if (next === "CATALOG" && selectedBlueprint) {
                    setValue("blueprintVersionId", selectedBlueprint.id, { shouldValidate: true })
                    setValue("productionMode", selectedBlueprint.productionMode)
                  }
                }}
                variant="outline"
                className="flex w-full sm:w-fit"
              >
                <ToggleGroupItem
                  value="CATALOG"
                  aria-label="使用项目模板"
                  disabled={!blueprintsLoading && blueprints.length === 0}
                  className="flex-1 sm:flex-none"
                >
                  使用项目模板
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="ASSISTANT_GENERATED"
                  aria-label="助理辅助"
                  className="flex-1 sm:flex-none"
                >
                  助理辅助
                </ToggleGroupItem>
              </ToggleGroup>

              {structureSource === "CATALOG" ? (
                <div className="flex flex-col gap-2">
                  <span className="font-medium text-sm">项目模板</span>
                  {blueprintsLoading ? (
                    <p className="text-muted-foreground text-sm">正在加载项目模板…</p>
                  ) : blueprints.length > 0 ? (
                    <ProjectBlueprintPicker
                      blueprints={blueprints}
                      value={selectedBlueprint?.id}
                      onChange={(value) => {
                        const blueprint = blueprints.find((item) => item.id === value)
                        setValue("blueprintVersionId", value)
                        if (blueprint) setValue("productionMode", blueprint.productionMode)
                      }}
                    />
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      当前类型没有已发布项目模板，请改由 Assistant 规划。
                    </p>
                  )}
                  {formState.errors.blueprintVersionId ? (
                    <p className="text-destructive text-xs">
                      {formState.errors.blueprintVersionId.message}
                    </p>
                  ) : null}
                </div>
              ) : (
                <Alert>
                  <Sparkles />
                  <AlertTitle>由 Assistant 规划项目结构</AlertTitle>
                  <AlertDescription>
                    {blueprints.length === 0 && !blueprintsLoading
                      ? "当前类型没有已发布 Blueprint，但不会阻断创建；填写目标后完成 Proposal 规划与确认即可。"
                      : "Assistant 将根据当前表单事实生成可审阅 Proposal；确认前不会创建项目。"}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          ) : null}

          {selectedType ? (
            <div className="flex flex-col gap-5">
              {!hasPreselectedBlueprint ? (
                <div className="flex flex-col gap-2">
                  <span className="font-medium text-sm">生产模式</span>
                  {structureSource === "CATALOG" ? (
                    <div className="w-fit rounded-md border bg-muted/20 px-3 py-2 text-sm">
                      {PRODUCTION_MODE_LABELS[productionMode]}
                    </div>
                  ) : (
                    <ToggleGroup
                      value={[productionMode]}
                      onValueChange={(values: string[]) => {
                        const next = values.at(-1)
                        if (
                          next === "standard" ||
                          next === "short_drama" ||
                          next === "motion_comic"
                        ) {
                          setValue("productionMode", next)
                        }
                      }}
                      variant="outline"
                      className="flex w-full flex-wrap justify-start"
                    >
                      <ToggleGroupItem value="standard" aria-label="标准制作">
                        标准制作
                      </ToggleGroupItem>
                      <ToggleGroupItem value="short_drama" aria-label="短剧">
                        短剧
                      </ToggleGroupItem>
                      <ToggleGroupItem value="motion_comic" aria-label="动态漫">
                        动态漫
                      </ToggleGroupItem>
                    </ToggleGroup>
                  )}
                </div>
              ) : null}

              <div className="flex flex-col gap-2">
                <span className="font-medium text-sm">投放渠道</span>
                {channelsLoading ? (
                  <p className="text-muted-foreground text-sm">正在加载渠道…</p>
                ) : (
                  <ChannelPicker
                    channels={channels.map((channel) => channel.code)}
                    value={channelCodes}
                    onChange={(value) => setValue("channelCodes", value)}
                  />
                )}
                <p className="text-muted-foreground text-xs">
                  可多选；未选择时使用项目类型的默认渠道。
                </p>
              </div>

              {structureSource === "CATALOG" && selectedBlueprint ? (
                <div className="grid gap-5 rounded-xl border bg-muted/20 p-4 lg:grid-cols-2">
                  <div className="flex flex-col gap-3">
                    <div>
                      <p className="font-medium text-sm">产物</p>
                      <p className="text-muted-foreground text-xs">
                        按项目模板默认数量创建，创建后可在项目中按需添加。
                      </p>
                    </div>
                    <SlotProductTree templates={slotTemplates} />
                  </div>

                  <div className="flex flex-col gap-3">
                    <div>
                      <p className="font-medium text-sm">生成流程</p>
                      <p className="text-muted-foreground text-xs">
                        创建后按此流程逐步生成，可在项目详情执行每一步。
                      </p>
                    </div>
                    <BlueprintActionSteps
                      steps={blueprintActions}
                      slotLabelByKey={slotLabelByKey}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {selectedType ? (
            <div className="flex flex-col gap-4 rounded-xl border bg-muted/10 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <span className="font-medium text-sm">项目资料</span>
                  <p className="text-muted-foreground text-xs">
                    提供任意一项资料，AI 会据此补全；品牌资料可选
                  </p>
                </div>
                {structureSource === "CATALOG" && selectedBlueprint ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!hasAnySource || !canRunAutoFill}
                    onClick={handleManualAutoFill}
                  >
                    {autoFillStatus === "running" ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <Sparkles />
                    )}
                    一键补全
                  </Button>
                ) : null}
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-medium text-sm">
                  品牌 / IP<span className="font-normal text-muted-foreground">（可选）</span>
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <BrandProfileSelect
                    profiles={profiles}
                    value={brandProfileId}
                    onChange={(value) => setValue("brandProfileId", value)}
                    disabled={profilesLoading}
                  />
                  {profiles.length === 0 && !profilesLoading ? (
                    <Link href="/studio/brands" className="text-primary text-sm hover:underline">
                      <Plus /> 新建并发布品牌资料
                    </Link>
                  ) : null}
                </div>
              </div>

              {descriptionInitializationField
                ? renderInitializationField(descriptionInitializationField)
                : null}

              {referenceFieldKey || briefDocumentSpec ? (
                <div className="flex flex-col gap-1">
                  <span className="font-medium text-sm">
                    {referenceDocumentSpec?.label ?? "项目文档"}
                    <span className="font-normal text-muted-foreground">（可选）</span>
                  </span>
                  <p className="text-muted-foreground text-xs">
                    {referenceDocumentSpec?.description ??
                      "选择或新建文档作为生成参考；参考资料固定使用当前版本。"}
                  </p>
                </div>
              ) : null}

              {briefDocumentSpec && briefDocument ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="gap-1">
                    <span className="text-muted-foreground">{briefDocumentSpec.label}</span>
                    <span className="max-w-60 truncate">{briefDocument.title}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`移除${briefDocumentSpec.label} ${briefDocument.title}`}
                      onClick={() => setBriefDocument(null)}
                    >
                      <X />
                    </Button>
                  </Badge>
                </div>
              ) : null}

              {referenceFieldKey ? (
                <>
                  {referenceDocumentIds.length > 0 ? (
                    <ul className="flex flex-wrap gap-2">
                      {referenceDocumentIds.map((id, index) => {
                        const query = referenceDocumentQueries[index]
                        const title =
                          query?.data?.title ??
                          referenceDocumentList?.find((document) => document.id === id)?.title ??
                          `文档 #${id}`
                        return (
                          <li key={id}>
                            <Badge variant="outline" className="gap-1">
                              {query?.isPending ? (
                                <LoaderCircle className="size-3 animate-spin" />
                              ) : query?.isError ? (
                                <CircleAlert className="size-3 text-destructive" />
                              ) : null}
                              <span className="max-w-60 truncate">{title}</span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                aria-label={`移除参考资料 ${title}`}
                                onClick={() => removeReferenceDocument(id)}
                              >
                                <X />
                              </Button>
                            </Badge>
                          </li>
                        )
                      })}
                    </ul>
                  ) : null}
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor={referenceDocumentSelectId}
                      className="text-muted-foreground text-xs"
                    >
                      添加已有文档（{referenceDocumentIds.length}/{referenceMaxCount}）
                    </label>
                    <Select
                      value="none"
                      onValueChange={(next) => {
                        const id = Number(next)
                        if (Number.isInteger(id) && id > 0) addReferenceDocument(id)
                      }}
                      disabled={referenceSlotsLeft === 0}
                    >
                      <SelectTrigger id={referenceDocumentSelectId} className="w-full">
                        <SelectValue>
                          {referenceSlotsLeft === 0
                            ? "已达上限"
                            : referenceDocumentListLoading
                              ? "正在加载文档…"
                              : "选择文档"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="none">暂不选择</SelectItem>
                          {(referenceDocumentList ?? [])
                            .filter(
                              (document) =>
                                !referenceDocumentIds.includes(document.id) &&
                                document.id !== briefDocument?.id
                            )
                            .map((document) => (
                              <SelectItem key={document.id} value={String(document.id)}>
                                {document.title}
                              </SelectItem>
                            ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              ) : null}

              {referenceFieldKey || briefDocumentSpec ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!canCreateMaterial}
                    onClick={newMaterialOpen.onTrue}
                  >
                    <FilePlus2 /> 新建资料
                  </Button>
                  <span className="text-muted-foreground text-xs">
                    {canCreateMaterial
                      ? briefSlotAvailable
                        ? `新建的资料将作为“${briefDocumentSpec?.label ?? "项目简报"}”。`
                        : "新建的资料将作为参考资料。"
                      : !briefDocumentSpec
                        ? "参考资料已达上限，移除后才能新建。"
                        : referenceFieldKey
                          ? `“${briefDocumentSpec.label}”已占用且参考资料已达上限，移除后才能新建。`
                          : `“${briefDocumentSpec.label}”已占用，移除后才能新建。`}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          {structureSource === "CATALOG" && selectedBlueprint && autoFill ? (
            <CreationDraftSuggestionPanel
              key={autoFill.triggerKey}
              blueprintVersionId={selectedBlueprint.id}
              fields={aiAssistedInitializationFields}
              targetKeys={autoFill.targetKeys}
              defaultInstruction={autoFill.instruction}
              onApply={applyAutoFillSuggestion}
              onCancel={() => setAutoFill(null)}
              autoRun
              onAutoSettled={handleAutoFillSettled}
            />
          ) : null}

          {advancedInitializationFields.length > 0 ? (
            <Collapsible
              open={briefOpen.value}
              onOpenChange={briefOpen.setValue}
              className="rounded-xl border bg-muted/10 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CollapsibleTrigger className="flex min-w-0 items-center gap-2 text-left [&[data-panel-open]_svg[data-brief-caret]]:rotate-90">
                  <ChevronRight
                    data-brief-caret
                    className="size-4 shrink-0 text-muted-foreground transition-transform"
                  />
                  <span className="font-medium text-sm">项目简报</span>
                  <span className="text-muted-foreground text-xs">
                    已完成 {completedAdvancedFieldCount}/{advancedInitializationFields.length}
                  </span>
                  {missingRequiredAdvancedFieldCount > 0 ? (
                    <Badge variant="destructive">
                      必填未完成 {missingRequiredAdvancedFieldCount} 项
                    </Badge>
                  ) : null}
                </CollapsibleTrigger>
                {structureSource === "CATALOG" && emptyAdvancedAiAssistedFieldKeys.length > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAiSuggestionTargetKeys(emptyAdvancedAiAssistedFieldKeys)}
                  >
                    <Sparkles /> AI 补全空白设置
                  </Button>
                ) : null}
              </div>
              <CollapsibleContent className="flex flex-col gap-4 pt-4">
                {advancedInitializationFields.map(renderInitializationField)}
              </CollapsibleContent>
            </Collapsible>
          ) : null}

          {structureSource === "CATALOG" &&
          selectedBlueprint &&
          aiSuggestionTargetKeys.length > 0 &&
          aiSuggestionTargetKeys.every((key) =>
            aiAssistedInitializationFields.some((field) => field.key === key)
          ) ? (
            <CreationDraftSuggestionPanel
              key={selectedBlueprint.id}
              blueprintVersionId={selectedBlueprint.id}
              fields={aiAssistedInitializationFields}
              targetKeys={aiSuggestionTargetKeys}
              defaultInstruction={buildCreationDraftInstruction(aiSuggestionTargetKeys)}
              onApply={applyCreationDraftSuggestion}
              onCancel={() => setAiSuggestionTargetKeys([])}
            />
          ) : null}

          {structureSource === "CATALOG" && appliedCreationProposal ? (
            <Alert>
              <Check />
              <AlertTitle>已采用 AI 初始化建议</AlertTitle>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>已补全内容会用于创建项目；对应字段需保持有值。</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setAppliedCreationProposal(null)
                    setCreationProposalError(null)
                  }}
                >
                  不使用本次补全
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}

          {creationProposalError ? (
            <Alert variant="destructive" role="alert">
              <CircleAlert />
              <AlertTitle>暂不能创建项目</AlertTitle>
              <AlertDescription>{creationProposalError}</AlertDescription>
            </Alert>
          ) : null}

          {structureSource === "ASSISTANT_GENERATED" && selectedType ? (
            <AssistantBlueprintProposalPanel
              creationContext={assistantCreationContext}
              planningDisabledReason={assistantPlanningBlockReason}
              onProposalChange={handleAssistantProposalChange}
              onUseFrozenContext={handleUseFrozenContext}
            />
          ) : null}

          {structureSource === "ASSISTANT_GENERATED" &&
          selectedAssistantProposal &&
          !assistantContextMatchesProposal ? (
            <Alert variant="destructive" role="alert">
              <CircleAlert />
              <AlertTitle>创建上下文与 Proposal 冻结事实不一致</AlertTitle>
              <AlertDescription>
                项目名称、目标、品牌版本、渠道、生产模式、参考资料或封面设置与当前 Proposal
                冻结事实不一致。请重新规划，或在 Proposal 面板中明确采用该服务端冻结上下文。
              </AlertDescription>
            </Alert>
          ) : null}

          {!canCreate ? (
            <p className="text-amber-600 text-sm">当前账号没有创建项目的权限。</p>
          ) : null}
          {assistantMaterializeBlockReason ? (
            <Alert role="status" aria-live="polite">
              <CircleAlert />
              <AlertTitle>暂不能创建 Assistant 规划项目</AlertTitle>
              <AlertDescription>{assistantMaterializeBlockReason}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex justify-end">
            <GlowButton
              tone="violet"
              size="lg"
              type="submit"
              disabled={
                !canCreate ||
                !selectedType ||
                (structureSource === "CATALOG"
                  ? !selectedBlueprint
                  : assistantMaterializeBlockReason !== null) ||
                coverUploading ||
                submitAfterAutoFill ||
                materialize.isPending
              }
            >
              <Sparkles />
              {materialize.isPending
                ? "创建中…"
                : submitAfterAutoFill
                  ? "正在补全资料…"
                  : "创建并开始生成"}
            </GlowButton>
          </div>
        </form>

        <Dialog open={newMaterialOpen.value} onOpenChange={handleNewMaterialOpenChange}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>新建项目资料</DialogTitle>
              <DialogDescription>
                粘贴产品介绍、活动说明等文本，AI 补全时会读取这份资料。
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${newMaterialId}-title`}>标题</Label>
                <Input
                  id={`${newMaterialId}-title`}
                  value={newMaterialTitle}
                  maxLength={200}
                  onChange={(event) => setNewMaterialTitle(event.target.value)}
                  placeholder="资料标题"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${newMaterialId}-content`}>正文</Label>
                <Textarea
                  id={`${newMaterialId}-content`}
                  value={newMaterialContent}
                  onChange={(event) => setNewMaterialContent(event.target.value)}
                  placeholder="粘贴资料正文"
                  className="min-h-40 resize-y"
                />
              </div>
              {newMaterialError ? (
                <p role="alert" className="text-destructive text-sm">
                  {newMaterialError}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleNewMaterialOpenChange(false)}
              >
                取消
              </Button>
              <Button
                type="button"
                disabled={
                  createMaterialDocument.isPending || !newMaterialTitle.trim() || !canCreateMaterial
                }
                onClick={handleCreateMaterial}
              >
                {createMaterialDocument.isPending ? (
                  <LoaderCircle className="animate-spin" />
                ) : null}
                {createMaterialDocument.isPending ? "创建中…" : "创建并使用"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </GlassCardBody>
    </GlassCard>
  )
}
