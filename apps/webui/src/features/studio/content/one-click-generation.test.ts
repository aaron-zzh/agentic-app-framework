/**
 * 一键生成纯逻辑单元测试：自动开启会话判定、冲突识别、图片预览条件与提议输入规整。
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import { ApiError } from "@/lib/api/errors"
import type { AigcProjectGenerationProposal } from "@/lib/api/rest/ai/aigc"
import {
  AUTOSTART_GENERATE,
  allProposalItemKeys,
  hasImageActionItem,
  isConflictError,
  resolveAutostartAction,
  toProposalItemsInput
} from "./one-click-generation"

const ready = {
  autostart: AUTOSTART_GENERATE,
  alreadyTriggered: false,
  dataReady: true,
  available: true
}

describe("resolveAutostartAction", () => {
  it("Given 无 autostart 参数、旧参数值或已触发过 When 判定 Then 不处理", () => {
    expect(resolveAutostartAction({ ...ready, autostart: null })).toBeNull()
    expect(resolveAutostartAction({ ...ready, autostart: "plan" })).toBeNull()
    expect(resolveAutostartAction({ ...ready, alreadyTriggered: true })).toBeNull()
  })

  it("Given 数据未就绪 When 判定 Then 等待", () => {
    expect(resolveAutostartAction({ ...ready, dataReady: false })).toBe("wait")
  })

  it("Given 无可一键生成的对象或无权限 When 判定 Then 跳过（只清除参数）", () => {
    expect(resolveAutostartAction({ ...ready, available: false })).toBe("skip")
  })

  it("Given 数据就绪且可用 When 判定 Then 开启会话（空闲由会话等待）", () => {
    expect(resolveAutostartAction(ready)).toBe("start")
  })
})

describe("isConflictError", () => {
  it("Given 409 When 判断 Then 视为冲突；其他错误不是", () => {
    expect(isConflictError(new ApiError(409, "busy"))).toBe(true)
    expect(isConflictError(new ApiError(400, "bad"))).toBe(false)
    expect(isConflictError(new Error("x"))).toBe(false)
  })
})

describe("hasImageActionItem", () => {
  it("Given 预置条目 When 存在 image. 动作 Then 展示图片提示词预览", () => {
    expect(
      hasImageActionItem([{ actionKey: "copy.generate" }, { actionKey: "image.generate" }])
    ).toBe(true)
    expect(hasImageActionItem([{ actionKey: "concept.generate" }, { actionKey: undefined }])).toBe(
      false
    )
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
