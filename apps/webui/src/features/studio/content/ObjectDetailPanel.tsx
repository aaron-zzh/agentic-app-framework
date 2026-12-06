/**
 * Content Studio 对象详情、候选比较、RunTree 与作品面板。
 * @author AaronZZH & Kiro
 */

"use client"

import { GitCompareArrows, MessagesSquare } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ApiError } from "@/lib/api/errors"
import type {
  AigcObjectVersionStatus,
  AigcProject,
  AigcProjectObject,
  AigcProjectProgress
} from "@/lib/api/rest/ai/aigc"
import {
  useAdoptAigcObjectVersion,
  useAigcExecutionRuns,
  useAigcObjectVersions,
  useAigcProjectConversationContext,
  useAigcProjectReadiness,
  useRecordAigcDocumentCandidate,
  useRejectAigcObjectVersion
} from "@/lib/api/rest/ai/aigc"
import { notify } from "@/lib/notification"
import { useChatterStore } from "@/lib/store/chatter-store"
import { CandidateComparisonDialog } from "./CandidateComparisonDialog"
import { ExecutionRunTree } from "./ExecutionRunTree"
import { OBJECT_STATUS_LABELS, OBJECT_TYPE_LABELS } from "./graph/graph-projection"
import { ObjectWorkPanel } from "./ObjectWorkPanel"
import { isAutoDefaultDecision } from "./object-default-instruction"
import { planConfirmButtonLabel, planConfirmedMessage } from "./one-click-copy"
import { TimelinePanel } from "./TimelinePanel"

const VERSION_STATUS_LABELS: Record<AigcObjectVersionStatus, string> = {
  candidate: "候选",
  adopted: "已采用",
  rejected: "已否决",
  superseded: "已被取代"
}
const VERSION_STATUS_VARIANT = {
  candidate: "outline",
  adopted: "default",
  rejected: "destructive",
  superseded: "secondary"
} as const

export interface ObjectDetailPanelProps {
  open: boolean
  project: AigcProject
  object?: AigcProjectObject
  progress?: AigcProjectProgress
  lifecycleWritable: boolean
  canAction: boolean
  canAdopt: boolean
  canTimelineRead: boolean
  canTimelineCreate: boolean
  canTimelineUpdate: boolean
  canTimelineDelete: boolean
  /**
   * 当前对象是交付物依赖的规划对象且可发起生成时提供：采用候选即「确认规划并生成交付物」，
   * 采用成功后调用 onConfirm 自动生成全部一键交付物。
   */
  planConfirm?: { pending: boolean; onConfirm: () => void }
  onOpenChange: (open: boolean) => void
}

export function ObjectDetailPanel({
  open,
  project,
  object,
  progress,
  lifecycleWritable,
  canAction,
  canAdopt,
  canTimelineRead,
  canTimelineCreate,
  canTimelineUpdate,
  canTimelineDelete,
  planConfirm,
  onOpenChange
}: ObjectDetailPanelProps) {
  const [compareIds, setCompareIds] = useState<number[]>([])
  const [compareOpen, setCompareOpen] = useState(false)
  const [adoptId, setAdoptId] = useState<number | null>(null)
  const [rejectId, setRejectId] = useState<number | null>(null)
  const [reason, setReason] = useState("")
  const [candidateContent, setCandidateContent] = useState("")
  const [candidateSummary, setCandidateSummary] = useState("")
  const [runPage, setRunPage] = useState(1)
  const objectId = object?.id ?? null
  const objectCredits = progress?.objects.find((item) => item.objectId === objectId)?.credits
  const versionsQuery = useAigcObjectVersions(object?.projectId ?? null, objectId)
  const readinessQuery = useAigcProjectReadiness(
    object?.projectId ?? null,
    object?.contractRole === "OPTIONAL" && objectId !== null ? [objectId] : []
  )
  const runsQuery = useAigcExecutionRuns(
    {
      projectId: project.id,
      objectId: objectId ?? undefined,
      rootOnly: true,
      pageNo: runPage,
      pageSize: 20
    },
    object !== undefined
  )
  const adopt = useAdoptAigcObjectVersion()
  const reject = useRejectAigcObjectVersion()
  const recordDocumentCandidate = useRecordAigcDocumentCandidate()
  const conversationHintId = useId()
  const conversationContextQuery = useAigcProjectConversationContext(project.id)
  const setPendingDropItem = useChatterStore((state) => state.setPendingDropItem)
  const setChatterOpen = useChatterStore((state) => state.setOpen)
  const conversationDisabledReason = !lifecycleWritable
    ? `${project.status} 阶段内容只读，不能在对话中修改`
    : conversationContextQuery.data?.state !== "READY"
      ? "项目受控对话尚未就绪，请先在项目头部绑定 Assistant"
      : undefined

  /**
   * 把对象作为语义上下文送入受控项目对话。
   *
   * <p>不在此处创建 Task 或修改任何项目数据：副作用由服务端在 Assistant 触及写入边界时提升为 canonical Task，
   * 结果仍走 candidate 链。
   */
  function requestConversationalEdit(target: AigcProjectObject) {
    if (conversationDisabledReason !== undefined) return
    setPendingDropItem({
      type: "record",
      id: target.id,
      title: target.title || OBJECT_TYPE_LABELS[target.objectType],
      summary: `项目 #${project.id} · ${OBJECT_TYPE_LABELS[target.objectType]} · #${target.stableKey}`,
      semantics: {
        componentName: "AigcProjectObject",
        entity: "aigc_project_object",
        selectedIds: [String(target.id)]
      }
    })
    setChatterOpen(true)
  }
  const versions = versionsQuery.data ?? []
  const objectReadiness = readinessQuery.data?.find((item) => item.projectObjectId === objectId)
  const candidateAction =
    object?.outputContract === "DOCUMENT_VERSION" ? "candidate.record.document" : null
  const canRecordCandidate =
    canAction &&
    lifecycleWritable &&
    candidateAction !== null &&
    objectReadiness?.allowedActions.includes(candidateAction) === true
  const runTrees = runsQuery.data?.list ?? []
  const runTotal = runsQuery.data?.total ?? 0
  const canRunAction = canAction && lifecycleWritable
  const canAdoptCandidate =
    canAdopt &&
    lifecycleWritable &&
    objectReadiness?.allowedActions.includes("candidate.adopt") === true
  const canRejectCandidate =
    canAdopt &&
    lifecycleWritable &&
    objectReadiness?.allowedActions.includes("candidate.reject") === true
  const selectedAdopt = versions.find((version) => version.id === adoptId)
  const replacing = object?.adoptedVersionId != null && object.adoptedVersionId !== adoptId
  /** 当前采用版为自动默认采用时，换用候选无需填写原因。 */
  const adoptedIsAutoDefault = isAutoDefaultDecision(
    versions.find((version) => version.id === object?.adoptedVersionId)
  )
  const replaceReasonRequired = replacing && !adoptedIsAutoDefault
  const timelineAvailable = object?.objectType === "video_deliverable" && canTimelineRead

  // biome-ignore lint/correctness/useExhaustiveDependencies: 切换对象时必须重置面板本地状态
  useEffect(() => {
    setCompareIds([])
    setCompareOpen(false)
    setAdoptId(null)
    setRejectId(null)
    setReason("")
    setCandidateContent("")
    setCandidateSummary("")
    setRunPage(1)
  }, [objectId])

  function conflict(error: unknown) {
    if (error instanceof ApiError && error.code === 409) {
      notify.error("权威状态已变化，已刷新项目与候选版本，请重新选择")
      return
    }
    notify.error(error instanceof Error ? error.message : "操作失败")
  }

  /** 采用指定候选；替换手动采用版需填写原因，替换自动默认采用版或首次采用无需原因。 */
  function submitAdopt(versionId: number) {
    if (!canAdoptCandidate || !object) return
    const isReplacement = object.adoptedVersionId != null && object.adoptedVersionId !== versionId
    const reasonRequired = isReplacement && !adoptedIsAutoDefault
    if (reasonRequired && !reason.trim()) return
    adopt.mutate(
      {
        projectId: project.id,
        objectId: object.id,
        versionId,
        expectedAdoptedVersionId: object.adoptedVersionId,
        expectedProjectVersion: project.version,
        confirmedReplacement: isReplacement,
        reason: reasonRequired ? reason.trim() : undefined,
        idempotencyKey: crypto.randomUUID()
      },
      {
        onSuccess: () => {
          setAdoptId(null)
          setReason("")
          if (planConfirm) {
            notify.success(planConfirmedMessage(object))
            planConfirm.onConfirm()
            return
          }
          notify.success(isReplacement ? "已替换采用版本" : "候选版本已采用")
        },
        onError: conflict
      }
    )
  }

  /** 候选的采用入口：无需填写原因时一键采用，替换手动采用版时打开原因确认框。 */
  function requestAdopt(versionId: number) {
    if (!canAdoptCandidate || !object) return
    const isReplacement = object.adoptedVersionId != null && object.adoptedVersionId !== versionId
    const oneClick = (isReplacement && adoptedIsAutoDefault) || (planConfirm && !isReplacement)
    setReason("")
    if (oneClick) {
      submitAdopt(versionId)
      return
    }
    setAdoptId(versionId)
  }

  function adoptButtonLabel(): string {
    if (planConfirm && object) return planConfirmButtonLabel(object)
    if (!object?.adoptedVersionId) return "采用"
    return adoptedIsAutoDefault ? "换用此候选" : "替换采用"
  }

  function submitCandidate() {
    if (!object || !canRecordCandidate || !candidateContent.trim()) return
    const common = {
      projectId: project.id,
      objectId: object.id,
      expectedProjectVersion: project.version,
      expectedGraphRevision: project.graphRevision,
      content: candidateContent,
      summary: candidateSummary.trim() || undefined,
      idempotencyKey: crypto.randomUUID()
    }
    const options = {
      onSuccess: () => {
        setCandidateContent("")
        setCandidateSummary("")
        notify.success("已登记不可变候选版本")
      },
      onError: conflict
    }
    recordDocumentCandidate.mutate(
      { ...common, title: object.title ?? undefined, format: "MARKDOWN" },
      options
    )
  }

  function submitReject() {
    if (!canRejectCandidate || !object || rejectId === null || !reason.trim()) return
    reject.mutate(
      {
        projectId: project.id,
        objectId: object.id,
        versionId: rejectId,
        expectedProjectVersion: project.version,
        reason: reason.trim(),
        idempotencyKey: crypto.randomUUID()
      },
      {
        onSuccess: () => {
          setRejectId(null)
          setReason("")
          notify.success("候选版本已否决并记录原因")
        },
        onError: conflict
      }
    )
  }

  function toggleCompare(id: number, checked: boolean) {
    setCompareIds((current) =>
      checked
        ? [...current.filter((item) => item !== id), id].slice(-2)
        : current.filter((item) => item !== id)
    )
  }

  return (
    <Sheet open={open && object !== undefined} onOpenChange={onOpenChange}>
      <SheetContent className="w-[96vw] sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>
            {object?.title || (object ? OBJECT_TYPE_LABELS[object.objectType] : "对象详情")}
          </SheetTitle>
          <SheetDescription>
            {object
              ? `${OBJECT_TYPE_LABELS[object.objectType]} · #${object.stableKey}${lifecycleWritable ? "" : ` · ${project.status} 阶段只读`}`
              : "查看项目对象"}
          </SheetDescription>
          {object ? (
            <div className="flex flex-col items-start gap-1 px-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={conversationDisabledReason !== undefined}
                aria-describedby={conversationDisabledReason ? conversationHintId : undefined}
                onClick={() => requestConversationalEdit(object)}
              >
                <MessagesSquare />
                在对话中修改
              </Button>
              <p id={conversationHintId} className="text-muted-foreground text-xs">
                {conversationDisabledReason ??
                  "把该对象作为上下文送入项目对话；Assistant 产生副作用前会进入 canonical Task，结果仍形成候选而不自动替换采用版本。"}
              </p>
            </div>
          ) : null}
        </SheetHeader>

        {object ? (
          <Tabs
            key={object.id}
            defaultValue={object.outputContract === "DOCUMENT_VERSION" ? "versions" : "detail"}
            className="min-h-0 flex-1 px-4 pb-4"
          >
            <TabsList className="w-full">
              <TabsTrigger value="detail">详情</TabsTrigger>
              <TabsTrigger value="versions">候选与版本</TabsTrigger>
              <TabsTrigger value="executions">RunTree</TabsTrigger>
              {object.objectType === "deliverable_set" ? (
                <TabsTrigger value="work">作品</TabsTrigger>
              ) : null}
              {timelineAvailable ? <TabsTrigger value="timeline">时间线</TabsTrigger> : null}
            </TabsList>

            <TabsContent value="detail" className="min-h-0">
              <ScrollArea className="h-full pr-3">
                <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-3 rounded-xl border p-4 text-sm">
                  <dt className="text-muted-foreground">对象 ID</dt>
                  <dd>{object.id}</dd>
                  <dt className="text-muted-foreground">稳定 Key</dt>
                  <dd>{object.stableKey}</dd>
                  <dt className="text-muted-foreground">模板实例</dt>
                  <dd>
                    {object.blueprintTemplateKey
                      ? `${object.blueprintTemplateKey} / ${object.instanceNo ?? "-"}`
                      : "自定义对象"}
                  </dd>
                  <dt className="text-muted-foreground">合同角色</dt>
                  <dd>{object.contractRole}</dd>
                  <dt className="text-muted-foreground">语义角色</dt>
                  <dd>{object.semanticRole}</dd>
                  <dt className="text-muted-foreground">输出合同</dt>
                  <dd>{object.outputContract}</dd>
                  <dt className="text-muted-foreground">成熟度</dt>
                  <dd>{OBJECT_STATUS_LABELS[object.status]}</dd>
                  <dt className="text-muted-foreground">采用版本</dt>
                  <dd>{object.adoptedVersionId ? `#${object.adoptedVersionId}` : "尚未采用"}</dd>
                  <dt className="text-muted-foreground">摘要</dt>
                  <dd>{object.summary || "暂无摘要"}</dd>
                  <dt className="text-muted-foreground">累计消耗</dt>
                  <dd>
                    {objectCredits
                      ? `${objectCredits.netActual} 积分（已退款 ${objectCredits.refunded}）`
                      : "暂无实际消耗"}
                  </dd>
                </dl>
                <pre className="mt-4 max-h-80 overflow-auto rounded-xl border bg-muted/40 p-3 text-xs">
                  {JSON.stringify(object.payload ?? {}, null, 2)}
                </pre>
              </ScrollArea>
            </TabsContent>

            <TabsContent value="versions" className="min-h-0">
              <ScrollArea className="h-full pr-3">
                {candidateAction ? (
                  <div className="mb-4 space-y-3 rounded-xl border p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium text-sm">
                          {object.outputContract === "DOCUMENT_VERSION"
                            ? "手动创建文档候选"
                            : "登记文本候选"}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          {objectReadiness?.blockedReason ||
                            "保存后形成不可变候选，不会自动移动采用指针。"}
                        </p>
                      </div>
                      <Badge variant={canRecordCandidate ? "outline" : "secondary"}>
                        {objectReadiness?.state ?? "加载中"}
                      </Badge>
                    </div>
                    <Textarea
                      value={candidateContent}
                      onChange={(event) => setCandidateContent(event.target.value)}
                      placeholder={
                        object.outputContract === "DOCUMENT_VERSION"
                          ? "输入 Markdown 文档正文"
                          : "输入文本正文"
                      }
                      className="min-h-40 font-mono text-sm"
                      disabled={!canRecordCandidate}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Textarea
                        value={candidateSummary}
                        onChange={(event) => setCandidateSummary(event.target.value)}
                        placeholder="版本说明（可选）"
                        className="min-h-9 flex-1 resize-none"
                        disabled={!canRecordCandidate}
                      />
                      <Button
                        type="button"
                        disabled={
                          !canRecordCandidate ||
                          !candidateContent.trim() ||
                          recordDocumentCandidate.isPending
                        }
                        onClick={submitCandidate}
                      >
                        {recordDocumentCandidate.isPending ? "保存中..." : "保存为候选"}
                      </Button>
                    </div>
                  </div>
                ) : null}
                {versionsQuery.isLoading ? (
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-24" />
                    <Skeleton className="h-24" />
                  </div>
                ) : versions.length === 0 ? (
                  <Empty className="min-h-56">
                    <EmptyHeader>
                      <EmptyTitle>暂无对象版本</EmptyTitle>
                      <EmptyDescription>执行成功后会先产生不可变候选版本。</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3">
                      <p className="text-muted-foreground text-sm">
                        勾选任意两个候选或采用版进行比较（{compareIds.length}/2）
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={compareIds.length !== 2}
                        onClick={() => setCompareOpen(true)}
                      >
                        <GitCompareArrows />
                        比较
                      </Button>
                    </div>
                    {versions.map((version) => (
                      <div key={version.id} className="flex flex-col gap-2 rounded-xl border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Checkbox
                              checked={compareIds.includes(version.id)}
                              aria-label={`选择版本 ${version.versionNo} 比较`}
                              onCheckedChange={(checked) =>
                                toggleCompare(version.id, checked === true)
                              }
                            />
                            <p className="font-medium text-sm">版本 {version.versionNo}</p>
                            <Badge variant={VERSION_STATUS_VARIANT[version.status]}>
                              {VERSION_STATUS_LABELS[version.status]}
                            </Badge>
                            {version.status === "adopted" && isAutoDefaultDecision(version) ? (
                              <Badge variant="secondary">默认采用</Badge>
                            ) : null}
                          </div>
                          {version.status === "adopted" &&
                          planConfirm &&
                          isAutoDefaultDecision(version) ? (
                            <Button
                              type="button"
                              size="xs"
                              disabled={planConfirm.pending}
                              onClick={planConfirm.onConfirm}
                            >
                              确认规划并生成全部页面
                            </Button>
                          ) : null}
                          {version.status === "candidate" && canAdopt ? (
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                disabled={!canRejectCandidate || reject.isPending}
                                onClick={() => {
                                  if (!canRejectCandidate) return
                                  setReason("")
                                  setRejectId(version.id)
                                }}
                              >
                                否决
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                disabled={
                                  !canAdoptCandidate || adopt.isPending || planConfirm?.pending
                                }
                                onClick={() => requestAdopt(version.id)}
                              >
                                {adoptButtonLabel()}
                              </Button>
                            </div>
                          ) : null}
                        </div>
                        <p className="text-muted-foreground text-sm">
                          {version.summary || "暂无版本摘要"}
                        </p>
                        <div className="flex flex-wrap gap-x-4 text-muted-foreground text-xs">
                          <span>Run #{version.executionRunId ?? "-"}</span>
                          <span>{new Date(version.createTime).toLocaleString("zh-CN")}</span>
                          <span>{version.mediaVersionIds.length} 个 MediaVersion</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </TabsContent>

            <TabsContent value="executions" className="min-h-0">
              <ScrollArea className="h-full pr-3">
                {runsQuery.isLoading ? (
                  <Skeleton className="h-52" />
                ) : runTrees.length === 0 ? (
                  <Empty className="min-h-56">
                    <EmptyHeader>
                      <EmptyTitle>暂无执行记录</EmptyTitle>
                      <EmptyDescription>该对象还没有关联 ExecutionRun。</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <div className="flex flex-col gap-3">
                    <ExecutionRunTree roots={runTrees} canAction={canRunAction} />
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground text-xs">
                        Root {Math.min((runPage - 1) * 20 + 1, runTotal)}–
                        {Math.min(runPage * 20, runTotal)} / {runTotal}
                      </span>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={runPage <= 1 || runsQuery.isFetching}
                          onClick={() => setRunPage((page) => Math.max(1, page - 1))}
                        >
                          上一页
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={runPage * 20 >= runTotal || runsQuery.isFetching}
                          onClick={() => setRunPage((page) => page + 1)}
                        >
                          下一页
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </ScrollArea>
            </TabsContent>

            {object.objectType === "deliverable_set" ? (
              <TabsContent value="work" className="min-h-0">
                <ObjectWorkPanel project={project} object={object} />
              </TabsContent>
            ) : null}
            {timelineAvailable ? (
              <TabsContent value="timeline" className="min-h-0">
                <TimelinePanel
                  project={project}
                  object={object}
                  lifecycleWritable={lifecycleWritable}
                  canCreate={canTimelineCreate}
                  canUpdate={canTimelineUpdate}
                  canDelete={canTimelineDelete}
                />
              </TabsContent>
            ) : null}
          </Tabs>
        ) : null}
      </SheetContent>

      {object ? (
        <CandidateComparisonDialog
          open={compareOpen}
          projectId={project.id}
          objectId={object.id}
          leftVersionId={compareIds[0] ?? null}
          rightVersionId={compareIds[1] ?? null}
          onOpenChange={setCompareOpen}
        />
      ) : null}

      <Dialog
        open={adoptId !== null && canAdoptCandidate}
        onOpenChange={(next) => {
          if (!next) {
            setAdoptId(null)
            setReason("")
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{replacing ? "确认替换采用版本" : "采用候选版本"}</DialogTitle>
            <DialogDescription>
              {replacing
                ? `当前采用版 #${object?.adoptedVersionId} 将被版本 ${selectedAdopt?.versionNo ?? ""} 替换；CAS 冲突会刷新权威状态。`
                : "采用只移动当前对象的采用指针，不修改历史候选。"}
            </DialogDescription>
          </DialogHeader>
          {replaceReasonRequired ? (
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="填写替换原因（必填）"
            />
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAdoptId(null)}>
              取消
            </Button>
            <Button
              type="button"
              disabled={adopt.isPending || (replaceReasonRequired && !reason.trim())}
              onClick={() => {
                if (adoptId !== null) submitAdopt(adoptId)
              }}
            >
              {planConfirm ? "确认规划并生成全部页面" : "确认采用"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={rejectId !== null && canRejectCandidate}
        onOpenChange={(next) => {
          if (!next) {
            setRejectId(null)
            setReason("")
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>否决候选版本</DialogTitle>
            <DialogDescription>否决不会删除版本，原因将进入审计记录。</DialogDescription>
          </DialogHeader>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="填写否决原因（必填）"
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejectId(null)}>
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={reject.isPending || !reason.trim()}
              onClick={submitReject}
            >
              确认否决
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Sheet>
  )
}
