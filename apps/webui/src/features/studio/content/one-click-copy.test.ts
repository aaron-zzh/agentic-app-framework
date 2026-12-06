/**
 * 一键生成提示文案的单元测试。
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import {
  objectDisplayName,
  objectNamesText,
  oneClickBatchMessage,
  oneClickPresetDescription,
  oneClickStopLines
} from "./one-click-copy"

const objects = [
  { id: 1, title: "页面规划", stableKey: "pagePlan" },
  { id: 2, title: "  ", stableKey: "outline" },
  { id: 3, title: "图片 1", stableKey: "image-1" },
  { id: 4, title: "图片 2", stableKey: "image-2" },
  { id: 5, title: "文案", stableKey: "copy" }
]

describe("对象名", () => {
  it("Given 标题为空或对象缺失 When 取名 Then 回退为 stableKey 或 #id", () => {
    expect(objectDisplayName({ title: null, stableKey: "k" })).toBe("k")
    expect(objectNamesText([1, 2, 99], objects)).toBe("页面规划、outline、#99")
  })

  it("Given 超过 4 个对象 When 取名 Then 概括为等 N 项", () => {
    expect(objectNamesText([1, 2, 3, 4, 5], objects)).toBe(
      "页面规划、outline、图片 1、图片 2 等 5 项"
    )
  })
})

describe("批次文案", () => {
  it("Given 本批对象 When 拼装开始提示 Then 列出对象名", () => {
    expect(oneClickBatchMessage([3, 5], objects)).toBe(
      "已开始生成「图片 1、文案」，采用后将按依赖自动继续"
    )
  })

  it("Given 预置条目 When 拼装面板说明 Then 按数量与对象名，图片预览时追加提示", () => {
    const items = [{ targetKey: "image-1" }, { targetKey: "missing" }]
    expect(oneClickPresetDescription(items, objects, false)).toBe(
      "已按项目模板预填本批 2 项生成指令（图片 1、missing），确认后创建提议并启动；采用后将按依赖自动继续。"
    )
    expect(oneClickPresetDescription(items, objects, true)).toContain(
      "可展开查看图片目标的最终提示词；预览报错的目标需修正或移除。"
    )
  })
})

describe("oneClickStopLines", () => {
  it("Given 多种停止原因 When 列出 Then 按等待确认、需要提供、缺少上下文、生成失败排序", () => {
    const lines = oneClickStopLines(
      {
        awaitingAdoption: [1],
        needsInput: [2],
        needsContext: [
          { objectId: 3, reason: "缺少必需项目上下文: description" },
          { objectId: 4, reason: "缺少必需项目上下文: description" }
        ],
        failed: [5]
      },
      objects
    )
    expect(lines.map((line) => line.kind)).toEqual([
      "awaitingAdoption",
      "needsInput",
      "needsContext",
      "failed"
    ])
    expect(lines.map((line) => line.text)).toEqual([
      "等待确认：页面规划",
      "需要提供：outline",
      "缺少上下文：图片 1、图片 2（缺少必需项目上下文: description）",
      "未能生成：文案"
    ])
    expect(lines[3]?.objectIds).toEqual([5])
  })

  it("Given 无原因 When 列出 Then 为空", () => {
    expect(
      oneClickStopLines(
        { awaitingAdoption: [], needsInput: [], needsContext: [], failed: [] },
        objects
      )
    ).toEqual([])
  })
})
