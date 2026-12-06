/**
 * 一键完成交付步骤编排单元测试：审核策略裁剪、起点推导、剩余步骤、权限与 OPTIONAL 默认勾选。
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import type { AigcProjectConfigSnapshot } from "@/lib/api/rest/ai/aigc"
import {
  DELIVERY_STEPS,
  deliveryStepsFor,
  deliveryStepsFrom,
  isDeliveryReviewRequired,
  missingDeliveryPermissions,
  NO_REVIEW_DELIVERY_STEPS,
  resolveDeliveryStartStep,
  selectedOptionalIds
} from "./delivery-completion"

const none = {
  reviewRequired: true,
  hasPendingReview: false,
  hasApprovedReview: false,
  hasWork: false
}

function snapshot(
  reviewRequired: boolean,
  reviewMode: "PROJECT" | "NONE" | null
): AigcProjectConfigSnapshot["snapshot"] {
  return {
    slotTemplates: [],
    processPolicy: { reviewRequired, publicationPolicy: "NONE", confirmationGateKeys: [] },
    deliverableSets:
      reviewMode === null
        ? []
        : [
            {
              setTemplateKey: "deliverableSet",
              completionMode: "ALL_REQUIRED",
              reviewMode,
              publicationPolicy: "NONE"
            }
          ]
  }
}

describe("isDeliveryReviewRequired", () => {
  it("Given reviewRequired=true 且清单 reviewMode=PROJECT When 判定 Then 需要审核", () => {
    expect(isDeliveryReviewRequired(snapshot(true, "PROJECT"), "deliverableSet")).toBe(true)
  })

  it("Given reviewRequired=true 但清单 reviewMode=NONE When 判定 Then 该清单豁免", () => {
    expect(isDeliveryReviewRequired(snapshot(true, "NONE"), "deliverableSet")).toBe(false)
  })

  it("Given reviewRequired=false When 判定 Then 项目级不审核优先", () => {
    expect(isDeliveryReviewRequired(snapshot(false, "PROJECT"), "deliverableSet")).toBe(false)
    expect(isDeliveryReviewRequired(snapshot(false, "NONE"), "deliverableSet")).toBe(false)
  })

  it("Given reviewRequired=true 且找不到清单策略 When 判定 Then 按缺省 PROJECT 需要审核", () => {
    expect(isDeliveryReviewRequired(snapshot(true, null), "deliverableSet")).toBe(true)
  })

  it("Given 快照未加载 When 判定 Then 保守返回需要审核", () => {
    expect(isDeliveryReviewRequired(undefined, "deliverableSet")).toBe(true)
    expect(isDeliveryReviewRequired(null, null)).toBe(true)
  })
})

describe("deliveryStepsFor", () => {
  it("Given 审核策略 When 取步骤 Then 免审裁剪为评估、冻结、收录、完成", () => {
    expect(deliveryStepsFor(true)).toEqual(DELIVERY_STEPS)
    expect(deliveryStepsFor(false)).toEqual(["evaluate", "freeze", "collect", "complete"])
  })
})

describe("resolveDeliveryStartStep", () => {
  it("Given 可评估状态 When 推导 Then 从评估证据开始", () => {
    for (const status of ["MATERIALIZED", "CREATING", "EXECUTING", "ADOPTING"] as const) {
      expect(resolveDeliveryStartStep({ ...none, status })).toBe("evaluate")
      expect(resolveDeliveryStartStep({ ...none, reviewRequired: false, status })).toBe("evaluate")
    }
  })

  it("Given 审核中 When 有待审核记录 Then 从批准审核继续；否则不可推进", () => {
    expect(resolveDeliveryStartStep({ ...none, status: "REVIEWING", hasPendingReview: true })).toBe(
      "approve"
    )
    expect(resolveDeliveryStartStep({ ...none, status: "REVIEWING" })).toBeNull()
  })

  it("Given 交付中 When 已收录作品 Then 直接完成；仅审核通过则先收录", () => {
    expect(resolveDeliveryStartStep({ ...none, status: "DELIVERING", hasWork: true })).toBe(
      "complete"
    )
    expect(
      resolveDeliveryStartStep({ ...none, status: "DELIVERING", hasApprovedReview: true })
    ).toBe("collect")
    expect(resolveDeliveryStartStep({ ...none, status: "DELIVERING" })).toBeNull()
  })

  it("Given 免审且交付中 When 推导 Then 无需批准即从收录作品继续", () => {
    expect(resolveDeliveryStartStep({ ...none, reviewRequired: false, status: "DELIVERING" })).toBe(
      "collect"
    )
  })

  it("Given 已完成或已归档 When 推导 Then 不可推进", () => {
    expect(resolveDeliveryStartStep({ ...none, status: "COMPLETED" })).toBeNull()
    expect(resolveDeliveryStartStep({ ...none, status: "ARCHIVED" })).toBeNull()
  })
})

describe("deliveryStepsFrom", () => {
  it("Given 起点 When 列出剩余步骤 Then 按固定顺序且包含起点", () => {
    expect(deliveryStepsFrom(DELIVERY_STEPS, "evaluate")).toEqual([...DELIVERY_STEPS])
    expect(deliveryStepsFrom(DELIVERY_STEPS, "approve")).toEqual(["approve", "collect", "complete"])
    expect(deliveryStepsFrom(DELIVERY_STEPS, "complete")).toEqual(["complete"])
  })

  it("Given 免审步骤 When 列出剩余步骤 Then 不含审核步骤；起点不在步骤中返回空", () => {
    expect(deliveryStepsFrom(NO_REVIEW_DELIVERY_STEPS, "freeze")).toEqual([
      "freeze",
      "collect",
      "complete"
    ])
    expect(deliveryStepsFrom(NO_REVIEW_DELIVERY_STEPS, "approve")).toEqual([])
  })
})

describe("missingDeliveryPermissions", () => {
  const all = {
    evaluate: true,
    freeze: true,
    submit: true,
    approve: true,
    collect: true,
    complete: true
  }

  it("Given 全部有权限 When 检查 Then 无缺失", () => {
    expect(missingDeliveryPermissions(deliveryStepsFrom(DELIVERY_STEPS, "evaluate"), all)).toEqual(
      []
    )
  })

  it("Given 缺少已完成步骤的权限 When 只检查剩余步骤 Then 不受影响", () => {
    expect(missingDeliveryPermissions(["collect", "complete"], { ...all, freeze: false })).toEqual(
      []
    )
    expect(
      missingDeliveryPermissions(deliveryStepsFrom(DELIVERY_STEPS, "evaluate"), {
        ...all,
        complete: false
      })
    ).toEqual(["complete"])
  })

  it("Given 免审步骤 When 缺少审核权限 Then 不影响一键交付", () => {
    expect(
      missingDeliveryPermissions([...NO_REVIEW_DELIVERY_STEPS], {
        ...all,
        submit: false,
        approve: false
      })
    ).toEqual([])
  })
})

describe("selectedOptionalIds", () => {
  const objects = [
    { id: 3, adoptedVersionId: 9 },
    { id: 4, adoptedVersionId: null }
  ]

  it("Given 用户未改动 When 计算勾选 Then 默认勾选已采用的可选对象", () => {
    expect(selectedOptionalIds(objects, {})).toEqual([3])
  })

  it("Given 用户改过勾选 When 计算 Then 以用户为准", () => {
    expect(selectedOptionalIds(objects, { 3: false, 4: true })).toEqual([4])
  })
})
