/**
 * 一键生成提示文案的单元测试。
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import {
  ONE_CLICK_NO_DELIVERABLES_MESSAGE,
  objectDisplayName,
  oneClickButtonLabel,
  oneClickRunningTitle,
  oneClickStartedMessage,
  planConfirmButtonLabel,
  planConfirmedMessage
} from "./one-click-copy"

function item(targetKey: string) {
  return {
    targetType: "PROJECT_OBJECT" as const,
    targetKey,
    generationInstruction: "生成",
    dependencyKeys: [],
    requiredContextKeys: []
  }
}

describe("oneClickStartedMessage", () => {
  const objects = [
    { title: "页面规划", stableKey: "pagePlan" },
    { title: "  ", stableKey: "outline" }
  ]

  it("Given 规划阶段多个对象 When 拼装 Then 用显示名并以、连接", () => {
    expect(
      oneClickStartedMessage({ stage: "plan", items: [item("pagePlan"), item("outline")] }, objects)
    ).toBe("已开始生成「页面规划、outline」，可在任务面板查看进度")
  })

  it("Given 规划对象不在图谱 When 拼装 Then 回退为 targetKey", () => {
    expect(oneClickStartedMessage({ stage: "plan", items: [item("missing")] }, objects)).toBe(
      "已开始生成「missing」，可在任务面板查看进度"
    )
  })

  it("Given 交付物阶段 When 拼装 Then 给出交付物数量", () => {
    expect(
      oneClickStartedMessage({ stage: "deliverables", items: [item("a"), item("b")] }, objects)
    ).toBe("已开始生成 2 项交付物，未设确认门的结果将默认采用首个候选")
  })
})

describe("按钮与规划确认文案", () => {
  it("Given 预置阶段 When 取按钮与进行中文案 Then 按阶段区分", () => {
    expect(oneClickButtonLabel("plan")).toBe("一键生成规划")
    expect(oneClickButtonLabel("deliverables")).toBe("一键生成交付物")
    expect(oneClickRunningTitle("plan")).toBe("正在开始生成规划…")
    expect(oneClickRunningTitle("deliverables")).toBe("正在开始生成交付物…")
  })

  it("Given 规划对象 When 取确认文案 Then 使用对象显示名", () => {
    expect(planConfirmButtonLabel({ title: "文章大纲", stableKey: "outline" })).toBe(
      "确认「文章大纲」并生成交付物"
    )
    expect(planConfirmedMessage({ title: null, stableKey: "outline" })).toBe(
      "已确认「outline」，正在开始生成交付物"
    )
    expect(objectDisplayName({ title: null, stableKey: "k" })).toBe("k")
    expect(ONE_CLICK_NO_DELIVERABLES_MESSAGE).toBe("项目模板没有可一键生成的交付物")
  })
})
