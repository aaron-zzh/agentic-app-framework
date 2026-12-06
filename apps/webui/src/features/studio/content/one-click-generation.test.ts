/**
 * 一键生成纯逻辑单元测试：自动开始判定、409 重试策略与提议输入规整。
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import { ApiError } from "@/lib/api/errors"
import type { AigcProjectGenerationProposal } from "@/lib/api/rest/ai/aigc"
import {
  AUTOSTART_PLAN,
  allProposalItemKeys,
  CONFLICT_MAX_RETRIES,
  CONFLICT_RETRY_INTERVAL_MS,
  isConflictError,
  resolveAutostartAction,
  shouldRetryConflict,
  toProposalItemsInput
} from "./one-click-generation"

const ready = {
  autostart: AUTOSTART_PLAN,
  alreadyTriggered: false,
  dataReady: true,
  presetStage: "plan" as const,
  hasCurrentTask: false
}

describe("resolveAutostartAction", () => {
  it("Given 无 autostart 参数或已触发过 When 判定 Then 不处理", () => {
    expect(resolveAutostartAction({ ...ready, autostart: null })).toBeNull()
    expect(resolveAutostartAction({ ...ready, autostart: "other" })).toBeNull()
    expect(resolveAutostartAction({ ...ready, alreadyTriggered: true })).toBeNull()
  })

  it("Given 数据未就绪或有进行中任务 When 判定 Then 等待", () => {
    expect(resolveAutostartAction({ ...ready, dataReady: false })).toBe("wait")
    expect(resolveAutostartAction({ ...ready, hasCurrentTask: true })).toBe("wait")
  })

  it("Given 预置不是规划阶段 When 判定 Then 跳过（只清除参数）", () => {
    expect(resolveAutostartAction({ ...ready, presetStage: "deliverables" })).toBe("skip")
    expect(resolveAutostartAction({ ...ready, presetStage: null })).toBe("skip")
  })

  it("Given 规划阶段且空闲 When 判定 Then 开始", () => {
    expect(resolveAutostartAction(ready)).toBe("start")
  })
})

describe("409 重试策略", () => {
  it("Given 409 When 判断 Then 视为冲突；其他错误不是", () => {
    expect(isConflictError(new ApiError(409, "busy"))).toBe(true)
    expect(isConflictError(new ApiError(400, "bad"))).toBe(false)
    expect(isConflictError(new Error("x"))).toBe(false)
  })

  it("Given 409 When 已重试次数未达上限 Then 继续重试；达到上限停止", () => {
    const conflict = new ApiError(409, "busy")
    expect(shouldRetryConflict(conflict, 0)).toBe(true)
    expect(shouldRetryConflict(conflict, CONFLICT_MAX_RETRIES - 1)).toBe(true)
    expect(shouldRetryConflict(conflict, CONFLICT_MAX_RETRIES)).toBe(false)
    expect(shouldRetryConflict(new ApiError(500, "x"), 0)).toBe(false)
  })

  it("Given 策略常量 When 读取 Then 每 5 秒最多 6 次", () => {
    expect(CONFLICT_RETRY_INTERVAL_MS).toBe(5000)
    expect(CONFLICT_MAX_RETRIES).toBe(6)
  })
})

describe("提议输入与全选", () => {
  it("Given 预置条目 When 规整 Then 补齐依赖数组、去空白并统一必须确认", () => {
    expect(
      toProposalItemsInput([
        {
          targetType: "PROJECT_OBJECT",
          targetKey: " page-1 ",
          actionKey: "image.generate",
          generationInstruction: " 生成首页 "
        }
      ])
    ).toEqual([
      {
        targetType: "PROJECT_OBJECT",
        targetKey: "page-1",
        actionKey: "image.generate",
        generationInstruction: "生成首页",
        dependencyKeys: [],
        requiredContextKeys: [],
        confirmationPolicy: "REQUIRED"
      }
    ])
  })

  it("Given 提议 When 取批准目标 Then 返回全部 itemKey", () => {
    const proposal = {
      items: [{ itemKey: "a" }, { itemKey: "b" }]
    } as AigcProjectGenerationProposal
    expect(allProposalItemKeys(proposal)).toEqual(["a", "b"])
  })
})
