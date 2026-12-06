/**
 * 一键完成交付的步骤编排：按项目权威状态推导起点，按顺序列出剩余步骤与所需权限。
 *
 * <p>步骤固定为 评估证据 → 冻结交付清单 → 提交审核 → 批准审核 → 收录作品 → 完成项目；
 * 服务端完成项目要求至少一个固定已批准清单的作品，因此收录作品是完成前的必经步骤。
 *
 * @example
 * const start = resolveDeliveryStartStep({ status: "ADOPTING", hasPendingReview: false,
 *   hasApprovedReview: false, hasWork: false }) // "evaluate"
 * const steps = deliveryStepsFrom(start) // 六步全部
 * @author AaronZZH & Kiro
 */

import type { AigcProjectStatus } from "@/lib/api/rest/ai/aigc"

export type DeliveryStep = "evaluate" | "freeze" | "submit" | "approve" | "collect" | "complete"

export const DELIVERY_STEPS: readonly DeliveryStep[] = [
  "evaluate",
  "freeze",
  "submit",
  "approve",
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
 * 一键完成交付的起点：已完成的步骤不重做，从下一步继续。
 * 审核中但没有待审核记录、交付中但审核未通过、或项目已完成 / 归档时返回 null（不可一键推进）。
 */
export function resolveDeliveryStartStep(input: {
  status: AigcProjectStatus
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
    return input.hasApprovedReview ? "collect" : null
  }
  return null
}

/** 从起点开始的剩余步骤（含起点）。 */
export function deliveryStepsFrom(start: DeliveryStep): DeliveryStep[] {
  return DELIVERY_STEPS.slice(DELIVERY_STEPS.indexOf(start))
}

/** 剩余步骤中当前账号缺少权限的步骤；非空时不提供一键完成交付。 */
export function missingDeliveryPermissions(
  steps: DeliveryStep[],
  permissions: Record<DeliveryStep, boolean>
): DeliveryStep[] {
  return steps.filter((step) => !permissions[step])
}
