/**
 * 一键生成按依赖分批推进判定的单元测试：以通用模板 concept → image/copy → imageHighlight/voiceover 为例。
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import type { AigcObjectReadiness, AigcProjectObject } from "@/lib/api/rest/ai/aigc"
import {
  isOneClickEligible,
  oneClickAttemptKey,
  resolveOneClickAdvance,
  shouldKeepSessionOpen
} from "./one-click-advance"

function object(
  id: number,
  stableKey: string,
  overrides: Partial<AigcProjectObject> = {}
): AigcProjectObject {
  return {
    id,
    stableKey,
    title: stableKey,
    objectType: "image_deliverable",
    sortOrder: id,
    contractRole: "REQUIRED",
    semanticRole: "DELIVERABLE",
    outputContract: "MEDIA_VERSION",
    adoptedVersionId: null,
    defaultActionKey: `${stableKey}.generate`,
    userInstructionJson: JSON.stringify({ instruction: `生成 ${stableKey}` }),
    ...overrides
  } as AigcProjectObject
}

function ready(
  target: AigcProjectObject,
  state: AigcObjectReadiness["state"],
  overrides: Partial<AigcObjectReadiness> = {}
): AigcObjectReadiness {
  return {
    projectObjectId: target.id,
    actionKey: target.defaultActionKey,
    state,
    dependencyObjectIds: [],
    inputVersions: [],
    blockedReason: null,
    allowedActions: target.defaultActionKey ? [target.defaultActionKey] : [],
    ...overrides
  }
}

const concept = object(1, "concept", {
  semanticRole: "WORKING_ARTIFACT",
  outputContract: "DOCUMENT_VERSION"
})
const image1 = object(2, "image-1", { defaultActionKey: "image.generate" })
const image2 = object(3, "image-2", { defaultActionKey: "image.generate" })
const copy = object(4, "copy", { outputContract: "INLINE_OBJECT_VERSION" })
const highlight = object(5, "imageHighlight", { defaultActionKey: "image.highlight_generate" })
const voiceover = object(6, "voiceover", { contractRole: "OPTIONAL" })
const deliverableSet = object(7, "deliverableSet", { outputContract: "COMPOSITE_MANIFEST" })
const excluded = object(8, "excluded", { contractRole: "EXCLUDED" })
const noInstruction = object(9, "video", { userInstructionJson: null })

const allObjects = [concept, image1, image2, copy, highlight, voiceover, deliverableSet]

function adopted(target: AigcProjectObject, versionId: number): AigcProjectObject {
  return { ...target, adoptedVersionId: versionId }
}

const idle = { hasCurrentTask: false, attemptedKeys: new Set<string>() }

describe("isOneClickEligible", () => {
  it("Given 组合清单、EXCLUDED、无指令或无默认动作 When 判定 Then 不入范围；OPTIONAL 有指令纳入", () => {
    expect(isOneClickEligible(deliverableSet)).toBe(false)
    expect(isOneClickEligible(excluded)).toBe(false)
    expect(isOneClickEligible(noInstruction)).toBe(false)
    expect(isOneClickEligible({ ...concept, defaultActionKey: null })).toBe(false)
    expect(isOneClickEligible({ ...concept, semanticRole: "REFERENCE" })).toBe(false)
    expect(isOneClickEligible(voiceover)).toBe(true)
    expect(isOneClickEligible(concept)).toBe(true)
  })
})

describe("oneClickAttemptKey", () => {
  it("Given 输入版本顺序不同 When 计算 Then 键相同；无 readiness 时只含对象 id", () => {
    const left = oneClickAttemptKey(5, {
      inputVersions: [
        { projectObjectId: 1, objectVersionId: 9, source: "ADOPTED" },
        { projectObjectId: 2, objectVersionId: 3, source: "ADOPTED" }
      ]
    })
    const right = oneClickAttemptKey(5, {
      inputVersions: [
        { projectObjectId: 2, objectVersionId: 3, source: "ADOPTED" },
        { projectObjectId: 1, objectVersionId: 9, source: "ADOPTED" }
      ]
    })
    expect(left).toBe("5:3,9")
    expect(right).toBe(left)
    expect(oneClickAttemptKey(5, undefined)).toBe("5:")
  })
})

describe("resolveOneClickAdvance 通用模板三批顺序", () => {
  it("Given 全部未采用 When 判定 Then 第 1 批只有创意方向", () => {
    const advance = resolveOneClickAdvance({
      ...idle,
      objects: [...allObjects, excluded, noInstruction],
      readiness: [
        ready(concept, "READY"),
        ready(image1, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [1] }),
        ready(image2, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [1] }),
        ready(copy, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [1] }),
        ready(highlight, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [1, 2, 3] }),
        ready(voiceover, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [4] }),
        ready(excluded, "READY"),
        ready(noInstruction, "READY")
      ]
    })
    expect(advance.kind).toBe("start")
    if (advance.kind !== "start") return
    expect(advance.batch.objectIds).toEqual([1])
    expect(advance.batch.items).toEqual([
      {
        targetType: "PROJECT_OBJECT",
        targetKey: "concept",
        actionKey: "concept.generate",
        generationInstruction: "生成 concept",
        dependencyKeys: [],
        requiredContextKeys: []
      }
    ])
    expect(advance.batch.key).toBe("1:")
  })

  it("Given 创意方向出候选待确认 When 判定 Then 停在等待确认且会话保持开启", () => {
    const advance = resolveOneClickAdvance({
      ...idle,
      objects: allObjects,
      readiness: [
        ready(concept, "PENDING_CANDIDATE"),
        ready(image1, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [1] })
      ]
    })
    expect(advance).toEqual({
      kind: "stopped",
      reasons: { awaitingAdoption: [1], needsInput: [], needsContext: [], failed: [] }
    })
    if (advance.kind === "stopped") expect(shouldKeepSessionOpen(advance.reasons)).toBe(true)
  })

  it("Given 创意方向已采用 When 判定 Then 第 2 批为图片与文案；合成海报在任一图片未采用时不入批", () => {
    const conceptInput = [{ projectObjectId: 1, objectVersionId: 11, source: "ADOPTED" }]
    const advance = resolveOneClickAdvance({
      ...idle,
      objects: [adopted(concept, 11), image1, image2, copy, highlight, voiceover],
      readiness: [
        ready(concept, "SATISFIED"),
        ready(image1, "AWAITING_CONFIRMATION", { inputVersions: conceptInput }),
        ready(image2, "AWAITING_CONFIRMATION", { inputVersions: conceptInput }),
        ready(copy, "READY", { inputVersions: conceptInput }),
        ready(highlight, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [1, 2, 3] }),
        ready(voiceover, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [4] })
      ]
    })
    expect(advance.kind === "start" ? advance.batch.objectIds : null).toEqual([2, 3, 4])
  })

  it("Given 图片与文案已采用 When 判定 Then 第 3 批为合成海报与配音", () => {
    const advance = resolveOneClickAdvance({
      ...idle,
      objects: [
        adopted(concept, 11),
        adopted(image1, 12),
        adopted(image2, 13),
        adopted(copy, 14),
        highlight,
        voiceover
      ],
      readiness: [
        ready(highlight, "AWAITING_CONFIRMATION"),
        ready(voiceover, "READY", {
          inputVersions: [{ projectObjectId: 4, objectVersionId: 14, source: "ADOPTED" }]
        })
      ]
    })
    expect(advance.kind === "start" ? advance.batch.objectIds : null).toEqual([5, 6])
  })

  it("Given 允许动作不含默认动作 When 判定 Then 不入批", () => {
    const advance = resolveOneClickAdvance({
      ...idle,
      objects: [concept],
      readiness: [ready(concept, "READY", { allowedActions: ["candidate.record.document"] })]
    })
    expect(advance).toEqual({
      kind: "stopped",
      reasons: { awaitingAdoption: [], needsInput: [], needsContext: [], failed: [] }
    })
  })

  it("Given 范围内对象均已采用 When 判定 Then 全部完成", () => {
    const advance = resolveOneClickAdvance({
      ...idle,
      objects: [adopted(concept, 11), adopted(copy, 14), deliverableSet],
      readiness: [ready(concept, "SATISFIED"), ready(copy, "SATISFIED")]
    })
    expect(advance).toEqual({ kind: "done" })
  })
})

describe("resolveOneClickAdvance 忙碌与停止原因", () => {
  it("Given 有当前 Task 或范围内有活动 Run When 判定 Then 忙碌", () => {
    expect(
      resolveOneClickAdvance({
        ...idle,
        hasCurrentTask: true,
        objects: [concept],
        readiness: [ready(concept, "READY")]
      })
    ).toEqual({ kind: "busy" })
    expect(
      resolveOneClickAdvance({
        ...idle,
        objects: [concept, copy],
        readiness: [ready(concept, "ACTIVE_RUN"), ready(copy, "READY")]
      })
    ).toEqual({ kind: "busy" })
  })

  it("Given 以相同输入尝试过 When 判定 Then 归为生成失败；上游替换采用后可再次入批", () => {
    const input = [{ projectObjectId: 1, objectVersionId: 11, source: "ADOPTED" }]
    const attemptedKeys = new Set([oneClickAttemptKey(4, { inputVersions: input })])
    const failed = resolveOneClickAdvance({
      hasCurrentTask: false,
      attemptedKeys,
      objects: [adopted(concept, 11), copy],
      readiness: [ready(copy, "READY", { inputVersions: input })]
    })
    expect(failed).toEqual({
      kind: "stopped",
      reasons: { awaitingAdoption: [], needsInput: [], needsContext: [], failed: [4] }
    })
    if (failed.kind === "stopped") expect(shouldKeepSessionOpen(failed.reasons)).toBe(false)

    const replaced = resolveOneClickAdvance({
      hasCurrentTask: false,
      attemptedKeys,
      objects: [adopted(concept, 21), copy],
      readiness: [
        ready(copy, "READY", {
          inputVersions: [{ projectObjectId: 1, objectVersionId: 21, source: "ADOPTED" }]
        })
      ]
    })
    expect(replaced.kind === "start" ? replaced.batch.objectIds : null).toEqual([4])
  })

  it("Given 部分对象失败而其他对象可推进 When 判定 Then 继续推进其他对象", () => {
    const attemptedKeys = new Set(["2:"])
    const advance = resolveOneClickAdvance({
      hasCurrentTask: false,
      attemptedKeys,
      objects: [image1, copy],
      readiness: [ready(image1, "READY"), ready(copy, "READY")]
    })
    expect(advance.kind === "start" ? advance.batch.objectIds : null).toEqual([4])
  })

  it("Given 上游不在范围内且未采用 When 判定 Then 需要提供上游；上游有待决候选则等待确认", () => {
    const topic = object(10, "topic", {
      semanticRole: "WORKING_ARTIFACT",
      defaultActionKey: null,
      userInstructionJson: null
    })
    const outline = object(11, "outline", { semanticRole: "WORKING_ARTIFACT" })
    const needsInput = resolveOneClickAdvance({
      ...idle,
      objects: [topic, outline],
      readiness: [ready(outline, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [10] })]
    })
    expect(needsInput).toEqual({
      kind: "stopped",
      reasons: { awaitingAdoption: [], needsInput: [10], needsContext: [], failed: [] }
    })

    const pending = resolveOneClickAdvance({
      ...idle,
      objects: [topic, outline],
      readiness: [
        ready(topic, "PENDING_CANDIDATE"),
        ready(outline, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [10] })
      ]
    })
    expect(pending.kind === "stopped" ? pending.reasons.awaitingAdoption : null).toEqual([10])
  })

  it("Given 上游在范围内 When 依赖阻断 Then 不重复提示需要提供", () => {
    const advance = resolveOneClickAdvance({
      ...idle,
      objects: [concept, image1],
      readiness: [
        ready(concept, "PENDING_CANDIDATE"),
        ready(image1, "BLOCKED_BY_DEPENDENCY", { dependencyObjectIds: [1] })
      ]
    })
    expect(advance.kind === "stopped" ? advance.reasons.needsInput : null).toEqual([])
  })

  it("Given 缺少上下文 When 判定 Then 归为缺少上下文并带服务端原因", () => {
    const advance = resolveOneClickAdvance({
      ...idle,
      objects: [concept],
      readiness: [
        ready(concept, "BLOCKED_BY_CONTEXT", { blockedReason: "缺少必需项目上下文: description" })
      ]
    })
    expect(advance).toEqual({
      kind: "stopped",
      reasons: {
        awaitingAdoption: [],
        needsInput: [],
        needsContext: [{ objectId: 1, reason: "缺少必需项目上下文: description" }],
        failed: []
      }
    })
  })
})
