/**
 * DeliverableSet 证据、冻结 Manifest、Review 与 Work 收录闭环。
 * OPTIONAL 选择仅保存在当前组件，不进入 Zustand 或 ProjectObject。
 * @author AaronZZH & Kiro
 */

"use client"

import { useBoolean } from "@aaf/hooks"
import {
  CheckCheck,
  ChevronDown,
  CircleCheckBig,
  ClipboardCheck,
  FileLock2,
  Library,
  LoaderCircle,
  RotateCcw,
  Send
} from "lucide-react"
import { useMemo, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Textarea } from "@/components/ui/textarea"
import type {
  AigcDeliverableSetCompletion,
  AigcProject,
  AigcProjectObject,
  AigcReview
} from "@/lib/api/rest/ai/aigc"
import {
  useAigcCompletionEvidence,
  useAigcProjectConfiguration,
  useAigcProjectLifecycle,
  useAigcReviews,
  useAigcWorks,
  useApproveAigcProjectReview,
  useCollectAigcWork,
  useEvaluateAigcDeliverableSet,
  useFetchAigcProject,
  useFreezeAigcDeliverableSet,
  useReturnAigcProjectReview,
  useSubmitAigcReview
} from "@/lib/api/rest/ai/aigc"
import { notify } from "@/lib/notification"
import {
  DELIVERY_STEP_LABELS,
  type DeliveryStep,
  deliveryStepsFor,
  deliveryStepsFrom,
  isDeliveryReviewRequired,
  missingDeliveryPermissions,
  resolveDeliveryStartStep,
  selectedOptionalIds
} from "./delivery-completion"

const REVIEW_LABEL: Record<AigcReview["status"], string> = {
  PENDING: "待审核",
  APPROVED: "已通过",
  RETURNED: "已退回",
  STALE: "证据已过期"
}
const REVIEW_VARIANT = {
  PENDING: "default",
  APPROVED: "secondary",
  RETURNED: "destructive",
  STALE: "outline"
} as const

/** 一键完成交付的进度：当前步骤、序号与结果；blocked 表示评估存在阻塞项。 */
interface DeliveryRunState {
  step: DeliveryStep
  index: number
  total: number
  status: "running" | "blocked" | "failed"
  error: string | null
}

export function DeliveryWorkflowPanel({
  project,
  objects,
  canEvaluate,
  canFreeze,
  canSubmitReview,
  canDecideReview,
  canCollect,
  canComplete
}: {
  project: AigcProject
  objects: AigcProjectObject[]
  canEvaluate: boolean
  canFreeze: boolean
  canSubmitReview: boolean
  canDecideReview: boolean
  canCollect: boolean
  /** 项目生命周期（完成项目）权限；一键完成交付的最后一步。 */
  canComplete: boolean
}) {
  const [optionalOverrides, setOptionalOverrides] = useState<Record<number, boolean>>({})
  const [evaluation, setEvaluation] = useState<AigcDeliverableSetCompletion | null>(null)
  const [comment, setComment] = useState("")
  const [deliveryRun, setDeliveryRun] = useState<DeliveryRunState | null>(null)
  const stepOperations = useBoolean(false)
  const setObject = objects.find((object) => object.objectType === "deliverable_set")
  const optionalObjects = useMemo(
    () =>
      objects.filter(
        (object) => object.parentId === setObject?.id && object.contractRole === "OPTIONAL"
      ),
    [objects, setObject?.id]
  )
  // 已采用的 OPTIONAL 对象默认纳入；用户改过的勾选以用户为准
  const optionalIds = selectedOptionalIds(optionalObjects, optionalOverrides)
  const { data: configuration, isSuccess: configurationLoaded } = useAigcProjectConfiguration(
    project.id
  )
  const reviewRequired = isDeliveryReviewRequired(
    configuration?.snapshot,
    setObject?.blueprintTemplateKey ?? null
  )
  const { data: reviews = [] } = useAigcReviews(project.id)
  const { data: completion } = useAigcCompletionEvidence(project.id)
  const { data: workPage } = useAigcWorks({ projectId: project.id })
  const evaluate = useEvaluateAigcDeliverableSet()
  const freeze = useFreezeAigcDeliverableSet()
  const submit = useSubmitAigcReview()
  const approve = useApproveAigcProjectReview()
  const returnReview = useReturnAigcProjectReview()
  const collect = useCollectAigcWork()
  const lifecycle = useAigcProjectLifecycle()
  const fetchProject = useFetchAigcProject()
  const manifestId = setObject?.adoptedVersionId ?? null
  const review =
    manifestId === null
      ? undefined
      : reviews.find(
          (item) =>
            item.subjectObjectId === setObject?.id && item.subjectObjectVersionId === manifestId
        )
  const work =
    manifestId === null
      ? undefined
      : workPage?.list.find(
          (item) =>
            item.deliverableSetObjectId === setObject?.id &&
            item.manifestObjectVersionId === manifestId
        )
  const evaluateEnabled =
    canEvaluate && ["MATERIALIZED", "CREATING", "EXECUTING", "ADOPTING"].includes(project.status)
  const freezeEnabled =
    canFreeze && ["MATERIALIZED", "CREATING", "EXECUTING", "ADOPTING"].includes(project.status)
  const submitReviewEnabled =
    reviewRequired && canSubmitReview && ["CREATING", "ADOPTING"].includes(project.status)
  const decideReviewEnabled = reviewRequired && canDecideReview && project.status === "REVIEWING"
  const collectWorkEnabled = canCollect && project.status === "DELIVERING"
  const deliveryStartStep = resolveDeliveryStartStep({
    status: project.status,
    reviewRequired,
    hasPendingReview: review?.status === "PENDING",
    hasApprovedReview: review?.status === "APPROVED",
    hasWork: work !== undefined
  })
  const deliveryAllSteps = deliveryStepsFor(reviewRequired)
  const deliverySteps = deliveryStartStep
    ? deliveryStepsFrom(deliveryAllSteps, deliveryStartStep)
    : []
  // 审核策略来自冻结快照，快照就绪前不提供一键入口
  const deliveryPermitted =
    configurationLoaded &&
    deliverySteps.length > 0 &&
    missingDeliveryPermissions(deliverySteps, {
      evaluate: canEvaluate,
      freeze: canFreeze,
      submit: canSubmitReview,
      approve: canDecideReview,
      collect: canCollect,
      complete: canComplete
    }).length === 0
  const deliveryRunning = deliveryRun?.status === "running"

  if (!setObject) {
    return (
      <Empty className="min-h-44">
        <EmptyHeader>
          <EmptyTitle>项目模板没有 DeliverableSet</EmptyTitle>
          <EmptyDescription>当前项目无法建立交付 Manifest，请检查固化的配置快照。</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  const setObjectId = setObject.id

  /**
   * 一键完成交付：从当前进度起按顺序执行剩余步骤，每步前读取最新项目版本；
   * 任一步失败或评估存在阻塞项即停止并展示，已完成的步骤不回滚。
   */
  async function runCompleteDelivery() {
    if (!deliveryStartStep || !deliveryPermitted || deliveryRunning) return
    const steps = deliveryStepsFrom(deliveryAllSteps, deliveryStartStep)
    let evaluated: AigcDeliverableSetCompletion | null = null
    let manifestVersionId: number | null = manifestId
    let currentReview: AigcReview | undefined = review
    for (const [index, step] of steps.entries()) {
      setDeliveryRun({ step, index, total: steps.length, status: "running", error: null })
      try {
        const latest = await fetchProject(project.id)
        switch (step) {
          case "evaluate": {
            evaluated = await evaluate.mutateAsync({
              projectId: project.id,
              setObjectId,
              includedOptionalObjectIds: optionalIds,
              expectedGraphRevision: latest.graphRevision
            })
            setEvaluation(evaluated)
            if (!evaluated.complete) {
              setDeliveryRun({ step, index, total: steps.length, status: "blocked", error: null })
              return
            }
            break
          }
          case "freeze": {
            if (!evaluated) throw new Error("缺少评估结果，请重新开始")
            const manifest = await freeze.mutateAsync({
              projectId: project.id,
              setObjectId,
              includedOptionalObjectIds: optionalIds,
              expectedGraphRevision: evaluated.graphRevision,
              expectedEvidenceHash: evaluated.evidenceHash,
              expectedProjectVersion: latest.version,
              idempotencyKey: crypto.randomUUID()
            })
            manifestVersionId = manifest.id
            setEvaluation(null)
            break
          }
          case "submit": {
            if (manifestVersionId === null) throw new Error("交付清单尚未冻结")
            currentReview = await submit.mutateAsync({
              projectId: project.id,
              setObjectId,
              manifestObjectVersionId: manifestVersionId,
              expectedProjectVersion: latest.version,
              idempotencyKey: crypto.randomUUID()
            })
            break
          }
          case "approve": {
            if (manifestVersionId === null || !currentReview) throw new Error("没有待审核的记录")
            currentReview = await approve.mutateAsync({
              projectId: project.id,
              reviewObjectId: currentReview.reviewObjectId,
              expectedManifestObjectVersionId: manifestVersionId,
              expectedProjectVersion: latest.version,
              expectedReviewVersion: currentReview.reviewVersion,
              comment: comment.trim() || undefined,
              idempotencyKey: crypto.randomUUID()
            })
            break
          }
          case "collect": {
            const manifestToCollect = currentReview?.subjectObjectVersionId ?? manifestVersionId
            if (manifestToCollect === null) throw new Error("没有可收录的交付清单")
            await collect.mutateAsync({
              projectId: project.id,
              deliverableSetObjectId: setObjectId,
              manifestObjectVersionId: manifestToCollect,
              expectedProjectVersion: latest.version,
              visibility: "PRIVATE",
              idempotencyKey: crypto.randomUUID()
            })
            break
          }
          case "complete": {
            await lifecycle.mutateAsync({
              projectId: project.id,
              action: "complete",
              expectedProjectVersion: latest.version,
              reason: "一键完成交付",
              idempotencyKey: crypto.randomUUID()
            })
            break
          }
        }
      } catch (error) {
        setDeliveryRun({
          step,
          index,
          total: steps.length,
          status: "failed",
          error: error instanceof Error ? error.message : "操作失败，请稍后重试"
        })
        return
      }
    }
    setDeliveryRun(null)
    setComment("")
    notify.success("交付已完成，项目进入全局只读")
  }

  function runEvaluation() {
    if (!evaluateEnabled) return
    evaluate.mutate(
      {
        projectId: project.id,
        setObjectId,
        includedOptionalObjectIds: optionalIds,
        expectedGraphRevision: project.graphRevision
      },
      {
        onSuccess: (result) => {
          setEvaluation(result)
          notify.success(result.complete ? "交付证据已满足" : "已评估交付证据")
        }
      }
    )
  }

  function runFreeze() {
    if (!freezeEnabled || !evaluation) return
    freeze.mutate(
      {
        projectId: project.id,
        setObjectId,
        includedOptionalObjectIds: optionalIds,
        expectedGraphRevision: evaluation.graphRevision,
        expectedEvidenceHash: evaluation.evidenceHash,
        expectedProjectVersion: project.version,
        idempotencyKey: crypto.randomUUID()
      },
      {
        onSuccess: () => {
          setEvaluation(null)
          notify.success(
            reviewRequired
              ? "Manifest 已冻结；后续证据变化会使旧 Review stale"
              : "交付清单已冻结，项目进入交付"
          )
        },
        onError: (error) =>
          notify.error(
            error instanceof Error
              ? `${error.message}；权威项目证据已刷新`
              : "冻结失败；权威项目证据已刷新"
          )
      }
    )
  }

  function decide(kind: "approve" | "return") {
    if (
      !decideReviewEnabled ||
      !review ||
      manifestId === null ||
      (kind === "return" && !comment.trim())
    )
      return
    const mutation = kind === "approve" ? approve : returnReview
    mutation.mutate(
      {
        projectId: project.id,
        reviewObjectId: review.reviewObjectId,
        expectedManifestObjectVersionId: manifestId,
        expectedProjectVersion: project.version,
        expectedReviewVersion: review.reviewVersion,
        comment: comment.trim() || undefined,
        idempotencyKey: crypto.randomUUID()
      },
      {
        onSuccess: () => {
          setComment("")
          notify.success(kind === "approve" ? "Manifest 已审核通过" : "Manifest 已退回")
        },
        onError: (error) =>
          notify.error(
            error instanceof Error
              ? `${error.message}；权威 Review 已刷新`
              : "审核失败；权威 Review 已刷新"
          )
      }
    )
  }

  return (
    <section className="flex flex-col gap-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">交付、审核与作品</h2>
          <p className="text-muted-foreground text-sm">
            DeliverableSet #{setObject.id} · graph r{project.graphRevision}
          </p>
        </div>
        {manifestId ? (
          <Badge variant="secondary">Manifest ObjectVersion #{manifestId}</Badge>
        ) : (
          <Badge variant="outline">尚未冻结</Badge>
        )}
      </div>

      {deliveryPermitted ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            disabled={deliveryRunning}
            onClick={() => void runCompleteDelivery()}
          >
            {deliveryRunning ? <LoaderCircle className="animate-spin" /> : <CircleCheckBig />}
            完成交付
          </Button>
          <span className="text-muted-foreground text-xs">
            {deliveryRun?.status === "running"
              ? `正在${DELIVERY_STEP_LABELS[deliveryRun.step]}（${deliveryRun.index + 1}/${deliveryRun.total}）…`
              : `依次${deliverySteps.map((step) => DELIVERY_STEP_LABELS[step]).join(" → ")}`}
          </span>
        </div>
      ) : null}

      {deliveryRun?.status === "failed" ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>「{DELIVERY_STEP_LABELS[deliveryRun.step]}」失败，已停止</AlertTitle>
          <AlertDescription>
            {deliveryRun.error}；已完成的步骤保留，修正后可再次点击「完成交付」从当前进度继续。
          </AlertDescription>
        </Alert>
      ) : deliveryRun?.status === "blocked" ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>交付证据尚未满足，已停止</AlertTitle>
          <AlertDescription>请先处理下方阻塞项，再点击「完成交付」。</AlertDescription>
        </Alert>
      ) : null}

      {optionalObjects.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-lg border p-3">
          <p className="font-medium text-sm">本次纳入的 OPTIONAL 槽位</p>
          {optionalObjects.map((object) => (
            <label
              key={object.id}
              htmlFor={`optional-object-${object.id}`}
              className="flex items-center gap-2 text-sm"
            >
              <Checkbox
                id={`optional-object-${object.id}`}
                checked={optionalIds.includes(object.id)}
                disabled={!evaluateEnabled}
                onCheckedChange={(checked) => {
                  setEvaluation(null)
                  setOptionalOverrides((current) => ({ ...current, [object.id]: checked === true }))
                }}
              />
              {object.title || object.stableKey}{" "}
              {object.adoptedVersionId ? `(采用版 #${object.adoptedVersionId})` : "（未采用）"}
            </label>
          ))}
          <p className="text-muted-foreground text-xs">
            已采用的可选内容默认纳入；选择只存在于本次 UI 会话，服务端 evaluate 会规范化
            REQUIRED/OPTIONAL/EXCLUDED。
          </p>
        </div>
      ) : null}

      {evaluateEnabled || freezeEnabled || (manifestId && !review && submitReviewEnabled) ? (
        <Collapsible open={stepOperations.value} onOpenChange={stepOperations.setValue}>
          <CollapsibleTrigger
            render={<Button type="button" variant="ghost" size="sm" />}
            className="[&[data-panel-open]_svg]:rotate-180"
          >
            <ChevronDown className="transition-transform" />
            分步操作
          </CollapsibleTrigger>
          <CollapsibleContent className="flex flex-wrap gap-2 pt-2">
            {evaluateEnabled ? (
              <Button
                type="button"
                variant="outline"
                disabled={evaluate.isPending || deliveryRunning}
                onClick={runEvaluation}
              >
                <ClipboardCheck />
                评估证据
              </Button>
            ) : null}
            {freezeEnabled ? (
              <Button
                type="button"
                disabled={!evaluation?.complete || freeze.isPending || deliveryRunning}
                onClick={runFreeze}
              >
                <FileLock2 />
                {reviewRequired ? "冻结 Manifest" : "冻结并进入交付"}
              </Button>
            ) : null}
            {manifestId && !review && submitReviewEnabled ? (
              <Button
                type="button"
                disabled={submit.isPending || deliveryRunning}
                onClick={() => {
                  if (!submitReviewEnabled) return
                  submit.mutate(
                    {
                      projectId: project.id,
                      setObjectId,
                      manifestObjectVersionId: manifestId,
                      expectedProjectVersion: project.version,
                      idempotencyKey: crypto.randomUUID()
                    },
                    { onSuccess: () => notify.success("Manifest 已提交审核") }
                  )
                }}
              >
                <Send />
                提交 Review
              </Button>
            ) : null}
          </CollapsibleContent>
        </Collapsible>
      ) : null}

      {evaluation ? (
        <Alert variant={evaluation.complete ? "default" : "destructive"}>
          <AlertTitle>{evaluation.complete ? "证据完整，可冻结" : "存在交付 blocker"}</AlertTitle>
          <AlertDescription className="flex flex-col gap-2">
            <span>evidenceHash: {evaluation.evidenceHash}</span>
            {evaluation.blockers.map((blocker) => (
              <span key={blocker}>• {blocker}</span>
            ))}
            <span>{evaluation.includedProjectObjectIds.length} 个对象将写入 Manifest</span>
          </AlertDescription>
        </Alert>
      ) : null}

      {review ? (
        <div className="flex flex-col gap-3 rounded-lg border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-medium text-sm">Review #{review.reviewObjectId}</p>
              <p className="text-muted-foreground text-xs">
                固定 Manifest #{review.subjectObjectVersionId} · evidence {review.evidenceHash}
              </p>
            </div>
            <Badge variant={REVIEW_VARIANT[review.status]}>{REVIEW_LABEL[review.status]}</Badge>
          </div>
          {review.comment ? <p className="text-sm">意见：{review.comment}</p> : null}
          {review.staleReason ? (
            <Alert variant="destructive">
              <AlertTitle>Review 已 stale</AlertTitle>
              <AlertDescription>
                {review.staleReason}；请重新 evaluate、freeze 并提交新 Review。
              </AlertDescription>
            </Alert>
          ) : null}
          {review.status === "PENDING" && decideReviewEnabled ? (
            <>
              <Textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="审核意见；退回时必填"
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={approve.isPending || returnReview.isPending || !comment.trim()}
                  onClick={() => decide("return")}
                >
                  <RotateCcw />
                  退回
                </Button>
                <Button
                  type="button"
                  disabled={approve.isPending || returnReview.isPending}
                  onClick={() => decide("approve")}
                >
                  <CheckCheck />
                  通过
                </Button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {project.status === "DELIVERING" && completion ? (
        <Alert variant={completion.satisfied ? "default" : "destructive"}>
          <AlertTitle>
            完成策略：{completion.publicationPolicy} · {completion.satisfied ? "已满足" : "未满足"}
          </AlertTitle>
          <AlertDescription>
            <span className="block">
              active Work {completion.activeWorkCount} · 成功渠道{" "}
              {completion.succeededChannelSpecVersionIds.length}/
              {completion.requiredChannelSpecVersionIds.length}
            </span>
            {completion.blockers.map((blocker) => (
              <span key={blocker} className="block">
                • {blocker}
              </span>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}

      {(review?.status === "APPROVED" || !reviewRequired) &&
      project.status === "DELIVERING" &&
      manifestId !== null ? (
        work ? (
          <Alert>
            <Library />
            <AlertTitle>已收录 Work #{work.id}</AlertTitle>
            <AlertDescription>
              精确固定 DeliverableSet #{work.deliverableSetObjectId} / Manifest #
              {work.manifestObjectVersionId}。
            </AlertDescription>
          </Alert>
        ) : collectWorkEnabled ? (
          <Button
            type="button"
            className="w-fit"
            disabled={collect.isPending}
            onClick={() => {
              if (!collectWorkEnabled) return
              collect.mutate(
                {
                  projectId: project.id,
                  deliverableSetObjectId: setObject.id,
                  manifestObjectVersionId:
                    reviewRequired && review ? review.subjectObjectVersionId : manifestId,
                  expectedProjectVersion: project.version,
                  visibility: "PRIVATE",
                  idempotencyKey: crypto.randomUUID()
                },
                {
                  onSuccess: () =>
                    notify.success(
                      reviewRequired
                        ? "已按 approved non-stale Manifest 收录 Work"
                        : "已按当前交付清单收录 Work"
                    )
                }
              )
            }}
          >
            <Library />
            收录为 Work
          </Button>
        ) : null
      ) : null}
    </section>
  )
}
