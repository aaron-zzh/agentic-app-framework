/**
 * 一键完成交付步骤编排单元测试。
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import {
  DELIVERY_STEPS,
  deliveryStepsFrom,
  missingDeliveryPermissions,
  resolveDeliveryStartStep
} from "./delivery-completion"

const none = { hasPendingReview: false, hasApprovedReview: false, hasWork: false }

describe("resolveDeliveryStartStep", () => {
  it("Given 可评估状态 When 推导 Then 从评估证据开始", () => {
    for (const status of ["MATERIALIZED", "CREATING", "EXECUTING", "ADOPTING"] as const) {
      expect(resolveDeliveryStartStep({ ...none, status })).toBe("evaluate")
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

  it("Given 已完成或已归档 When 推导 Then 不可推进", () => {
    expect(resolveDeliveryStartStep({ ...none, status: "COMPLETED" })).toBeNull()
    expect(resolveDeliveryStartStep({ ...none, status: "ARCHIVED" })).toBeNull()
  })
})

describe("deliveryStepsFrom", () => {
  it("Given 起点 When 列出剩余步骤 Then 按固定顺序且包含起点", () => {
    expect(deliveryStepsFrom("evaluate")).toEqual([...DELIVERY_STEPS])
    expect(deliveryStepsFrom("approve")).toEqual(["approve", "collect", "complete"])
    expect(deliveryStepsFrom("complete")).toEqual(["complete"])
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
    expect(missingDeliveryPermissions(deliveryStepsFrom("evaluate"), all)).toEqual([])
  })

  it("Given 缺少已完成步骤的权限 When 只检查剩余步骤 Then 不受影响", () => {
    expect(missingDeliveryPermissions(["collect", "complete"], { ...all, freeze: false })).toEqual(
      []
    )
    expect(
      missingDeliveryPermissions(deliveryStepsFrom("evaluate"), { ...all, complete: false })
    ).toEqual(["complete"])
  })
})
