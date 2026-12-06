/**
 * 对象默认指令读取、预填与自动默认采用判断的单元测试。
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import {
  getObjectDefaultInstruction,
  isAutoDefaultDecision,
  nextPrefilledInstruction
} from "./object-default-instruction"

describe("getObjectDefaultInstruction", () => {
  it("Given 合法、空白或非法的指令 JSON When 读取 Then 仅返回去空白的正文", () => {
    expect(getObjectDefaultInstruction({ userInstructionJson: '{"instruction":" 生成 "}' })).toBe(
      "生成"
    )
    expect(getObjectDefaultInstruction({ userInstructionJson: '{"instruction":"  "}' })).toBe("")
    expect(getObjectDefaultInstruction({ userInstructionJson: "{bad" })).toBe("")
    expect(getObjectDefaultInstruction({ userInstructionJson: null })).toBe("")
    expect(getObjectDefaultInstruction(undefined)).toBe("")
  })
})

describe("nextPrefilledInstruction", () => {
  it("Given 当前为空或仍为上一默认值 When 切换目标 Then 换成新默认值；用户改写保持不变", () => {
    expect(nextPrefilledInstruction("", "A", "B")).toBe("B")
    expect(nextPrefilledInstruction("A", "A", "B")).toBe("B")
    expect(nextPrefilledInstruction("自定义", "A", "B")).toBe("自定义")
  })
})

describe("isAutoDefaultDecision", () => {
  it("Given 决策方式 When 判断 Then 仅 AUTO_DEFAULT 为自动默认采用", () => {
    expect(isAutoDefaultDecision({ decisionMode: "AUTO_DEFAULT" })).toBe(true)
    expect(isAutoDefaultDecision({ decisionMode: "MANUAL" })).toBe(false)
    expect(isAutoDefaultDecision({ decisionMode: null })).toBe(false)
    expect(isAutoDefaultDecision(undefined)).toBe(false)
  })
})
