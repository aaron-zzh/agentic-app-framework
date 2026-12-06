/**
 * 一键完成交付的步骤编排：按冻结快照的审核策略裁剪步骤，按项目权威状态推导起点，列出剩余步骤与所需权限。
 *
 * <p>需要审核：评估证据 → 冻结交付清单 → 提交审核 → 批准审核 → 收录作品 → 完成项目；
 * 免审：评估证据 → 冻结交付清单（冻结即进入交付）→ 收录作品 → 完成项目。
 * 服务端完成项目要求至少一个固定当前清单的作品，因此收录作品是完成前的必经步骤。
 *
 * @example
 * const reviewRequired = isDeliveryReviewRequired(snapshot?.snapshot, setObject.blueprintTemplateKey)
 * const steps = deliveryStepsFor(reviewRequired)
 * const start = resolveDeliveryStartStep({ status: "ADOPTING", reviewRequired, hasPendingReview: false,
 *   hasApprovedReview: false, hasWork: false }) // "evaluate"
 * deliveryStepsFrom(steps, start) // 全部步骤
 * @author AaronZZH & Kiro
 */

import type {
  AigcProjectConfigSnapshot,
  AigcProjectObject,
  AigcProjectStatus
} from "@/lib/api/rest/ai/aigc"

export type DeliveryStep = "evaluate" | "freeze" | "submit" | "approve" | "collect" | "complete"

/** 需要审核时的完整步骤。 */
export const DELIVERY_STEPS: readonly DeliveryStep[] = [
  "evaluate",
  "freeze",
  "submit",
  "approve",
  "collect",
  "complete"
]

/** 免审时的步骤：冻结后直接进入交付。 */
export const NO_REVIEW_DELIVERY_STEPS: readonly DeliveryStep[] = [
  "evaluate",
  "freeze",
  "collect",
  "complete"
]

export const DELIVERY_STEP_LABELS: Record<DeliveryStep, string> = {
  evaluate: "评估证据",
  freeze: "冻结交付清单",
  submit: "提交审核",
  approve: "批准审核",
  collect: "收录作品",
  complete: "完成项目"
}

/** 可从头开始一键交付的项目状态；与评估、冻结入口的状态门控一致。 */
const EVALUABLE_STATUSES = new Set<AigcProjectStatus>([
  "MATERIALIZED",
  "CREATING",
  "EXECUTING",
  "ADOPTING"
])

/**
 * 交付包是否需要审核：`processPolicy.reviewRequired` 为 true 且该清单槽位的 `reviewMode` 为 `PROJECT`。
 * 快照未加载时保守返回 true（显示审核步骤）；后端是权威，误判时提交审核或收录会返回明确错误。
 */
export function isDeliveryReviewRequired(
  snapshot: AigcProjectConfigSnapshot["snapshot"] | null | undefined,
  setTemplateKey: string | null
): boolean {
  if (!snapshot) return true
  if (snapshot.processPolicy?.reviewRequired !== true) return false
  const setPolicy = snapshot.deliverableSets?.find((item) => item.setTemplateKey === setTemplateKey)
  return setPolicy?.reviewMode !== "NONE"
}

/** 按审核策略给出一键交付的全部步骤。 */
export function deliveryStepsFor(reviewRequired: boolean): readonly DeliveryStep[] {
  return reviewRequired ? DELIVERY_STEPS : NO_REVIEW_DELIVERY_STEPS
}

/**
 * 一键完成交付的起点：已完成的步骤不重做，从下一步继续。
 * 审核中但没有待审核记录、需审核的交付中但审核未通过、或项目已完成 / 归档时返回 null（不可一键推进）。
 */
export function resolveDeliveryStartStep(input: {
  status: AigcProjectStatus
  /** 交付包是否需要审核 */
  reviewRequired: boolean
  /** 当前清单有待审核的 Review */
  hasPendingReview: boolean
  /** 当前清单的 Review 已通过 */
  hasApprovedReview: boolean
  /** 当前清单已收录作品 */
  hasWork: boolean
}): DeliveryStep | null {
  if (EVALUABLE_STATUSES.has(input.status)) return "evaluate"
  if (input.status === "REVIEWING") return input.hasPendingReview ? "approve" : null
  if (input.status === "DELIVERING") {
    if (input.hasWork) return "complete"
    return !input.reviewRequired || input.hasApprovedReview ? "collect" : null
  }
  return null
}

/** 从起点开始的剩余步骤（含起点）；起点不在步骤中时返回空数组。 */
export function deliveryStepsFrom(
  steps: readonly DeliveryStep[],
  start: DeliveryStep
): DeliveryStep[] {
  const index = steps.indexOf(start)
  return index < 0 ? [] : steps.slice(index)
}

/** 剩余步骤中当前账号缺少权限的步骤；非空时不提供一键完成交付。 */
export function missingDeliveryPermissions(
  steps: DeliveryStep[],
  permissions: Record<DeliveryStep, boolean>
): DeliveryStep[] {
  return steps.filter((step) => !permissions[step])
}

/**
 * 交付面板 OPTIONAL 槽位的勾选：用户改过的以用户为准，其余默认勾选已采用的对象。
 *
 * @example
 * selectedOptionalIds([{ id: 3, adoptedVersionId: 9 }, { id: 4, adoptedVersionId: null }], {}) // [3]
 */
export function selectedOptionalIds(
  optionalObjects: Array<Pick<AigcProjectObject, "id" | "adoptedVersionId">>,
  overrides: Readonly<Record<number, boolean>>
): number[] {
  return optionalObjects
    .filter((object) => overrides[object.id] ?? object.adoptedVersionId != null)
    .map((object) => object.id)
}
