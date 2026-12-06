/**
 * 一键生成预置、规划对象与自动默认采用判断的单元测试。
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import type { AigcProjectObject } from "@/lib/api/rest/ai/aigc"
import {
  buildDeliverablesProposalPreset,
  buildOneClickProposalPreset,
  findDeliverablePlanObjectIds,
  isAutoDefaultDecision
} from "./object-default-instruction"

function object(
  id: number,
  objectType: AigcProjectObject["objectType"],
  overrides: Partial<AigcProjectObject> = {}
): AigcProjectObject {
  return {
    id,
    objectType,
    stableKey: `${objectType}-${id}`,
    sortOrder: id,
    semanticRole: "DELIVERABLE",
    outputContract: "MEDIA_VERSION",
    adoptedVersionId: null,
    defaultActionKey: `${objectType}.generate`,
    userInstructionJson: JSON.stringify({ instruction: `生成 ${id}` }),
    ...overrides
  } as AigcProjectObject
}

function plan(id: number, overrides: Partial<AigcProjectObject> = {}): AigcProjectObject {
  return object(id, "creative_concept", {
    semanticRole: "WORKING_ARTIFACT",
    outputContract: "DOCUMENT_VERSION",
    defaultActionKey: "concept.generate",
    ...overrides
  })
}

describe("buildOneClickProposalPreset", () => {
  it("Given 规划对象未采用 When 构建 Then 为规划阶段且只含规划", () => {
    const preset = buildOneClickProposalPreset([plan(1), object(2, "image_deliverable")])
    expect(preset?.stage).toBe("plan")
    expect(preset?.items.map((item) => item.targetKey)).toEqual(["creative_concept-1"])
    expect(preset?.items[0]?.actionKey).toBe("concept.generate")
  })

  it("Given 规划已采用 When 构建 Then 进入交付物阶段", () => {
    const preset = buildOneClickProposalPreset([
      plan(1, { adoptedVersionId: 10 }),
      object(2, "image_deliverable")
    ])
    expect(preset?.stage).toBe("deliverables")
  })

  it("Given 文章大纲为 WORKING_ARTIFACT When 构建 Then 不依赖对象类型识别规划", () => {
    const preset = buildOneClickProposalPreset([
      object(1, "article_outline", {
        semanticRole: "WORKING_ARTIFACT",
        outputContract: "DOCUMENT_VERSION",
        defaultActionKey: "outline.generate"
      }),
      object(2, "article_deliverable", { outputContract: "DOCUMENT_VERSION" })
    ])
    expect(preset?.stage).toBe("plan")
    expect(preset?.items.map((item) => item.targetKey)).toEqual(["article_outline-1"])
  })

  it("Given 规划无 defaultActionKey 或无默认指令 When 构建 Then 不进入规划阶段", () => {
    const preset = buildOneClickProposalPreset([
      plan(1, { defaultActionKey: null }),
      plan(2, { userInstructionJson: null }),
      object(3, "image_deliverable")
    ])
    expect(preset?.stage).toBe("deliverables")
  })

  it("Given 没有规划也没有交付物 When 构建 Then 返回 null", () => {
    expect(
      buildOneClickProposalPreset([object(1, "brief", { semanticRole: "STRUCTURE" })])
    ).toBeNull()
  })
})

describe("buildDeliverablesProposalPreset", () => {
  it("Given 图片、视频、文案与宣传页交付物 When 构建 Then 按 sortOrder 全部入选并使用各自默认动作", () => {
    const objects = [
      plan(1),
      object(4, "copy_deliverable", {
        outputContract: "INLINE_OBJECT_VERSION",
        defaultActionKey: "copy.generate"
      }),
      object(3, "video_deliverable", { defaultActionKey: "video.generate" }),
      object(2, "image_deliverable", { defaultActionKey: "image.generate" }),
      object(5, "article_deliverable", {
        stableKey: "landing-page",
        outputContract: "DOCUMENT_VERSION",
        defaultActionKey: "page.generate"
      })
    ]
    const preset = buildDeliverablesProposalPreset(objects)
    expect(preset?.stage).toBe("deliverables")
    expect(preset?.items.map((item) => [item.targetKey, item.actionKey])).toEqual([
      ["image_deliverable-2", "image.generate"],
      ["video_deliverable-3", "video.generate"],
      ["copy_deliverable-4", "copy.generate"],
      ["landing-page", "page.generate"]
    ])
  })

  it("Given 交付物无 defaultActionKey When 构建 Then 不入选且不兜底动作", () => {
    const preset = buildDeliverablesProposalPreset([
      object(2, "image_deliverable", { defaultActionKey: null }),
      object(3, "video_deliverable")
    ])
    expect(preset?.items.map((item) => item.targetKey)).toEqual(["video_deliverable-3"])
  })

  it("Given 文案交付物无默认指令 When 构建 Then 不入选", () => {
    const preset = buildDeliverablesProposalPreset([
      object(2, "copy_deliverable", { userInstructionJson: null }),
      object(3, "copy_deliverable", {
        userInstructionJson: JSON.stringify({ instruction: "  " })
      })
    ])
    expect(preset).toBeNull()
  })

  it("Given 组合清单交付物 When 构建 Then 排除 COMPOSITE_MANIFEST", () => {
    const preset = buildDeliverablesProposalPreset([
      object(1, "deliverable_set", { outputContract: "COMPOSITE_MANIFEST" }),
      object(2, "image_deliverable")
    ])
    expect(preset?.items.map((item) => item.targetKey)).toEqual(["image_deliverable-2"])
  })

  it("Given 没有交付物 When 构建 Then 返回 null", () => {
    expect(buildDeliverablesProposalPreset([plan(1)])).toBeNull()
  })
})

describe("findDeliverablePlanObjectIds", () => {
  const objects = [plan(1), plan(2), object(3, "video_deliverable")]

  it("Given 交付物 readiness 依赖规划 When 查找 Then 返回该规划", () => {
    const ids = findDeliverablePlanObjectIds(
      objects,
      [],
      [{ projectObjectId: 3, dependencyObjectIds: [1] }]
    )
    expect([...ids]).toEqual([1])
  })

  it("Given 图谱关系连接规划与交付物 When 查找 Then 任一方向均识别", () => {
    const ids = findDeliverablePlanObjectIds(
      objects,
      [{ sourceObjectId: 3, targetObjectId: 2 }],
      []
    )
    expect([...ids]).toEqual([2])
  })

  it("Given 规划无交付物依赖 When 查找 Then 为空", () => {
    expect(
      findDeliverablePlanObjectIds(objects, [], [{ projectObjectId: 2, dependencyObjectIds: [1] }])
        .size
    ).toBe(0)
  })

  it("Given 依赖方不是 WORKING_ARTIFACT 或交付物无默认动作 When 查找 Then 不识别", () => {
    const ids = findDeliverablePlanObjectIds(
      [
        object(1, "brief", { semanticRole: "STRUCTURE" }),
        plan(2),
        object(3, "image_deliverable"),
        object(4, "image_deliverable", { defaultActionKey: null })
      ],
      [{ sourceObjectId: 2, targetObjectId: 4 }],
      [{ projectObjectId: 3, dependencyObjectIds: [1] }]
    )
    expect(ids.size).toBe(0)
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
