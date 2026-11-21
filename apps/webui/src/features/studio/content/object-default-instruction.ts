/**
 * 项目对象默认生成指令：读取蓝图对象模板预留的 userInstruction，供生成入口预填。
 *
 * @example
 * const instruction = getObjectDefaultInstruction(object) // 未配置时返回空字符串
 * @author AaronZZH & Kiro
 */

import type {
  AigcProjectGenerationProposalItemInput,
  AigcProjectObject
} from "@/lib/api/rest/ai/aigc"

/** 返回对象模板的默认指令正文；未配置或 JSON 非法时返回空字符串。 */
export function getObjectDefaultInstruction(
  object: Pick<AigcProjectObject, "userInstructionJson"> | null | undefined
): string {
  const raw = object?.userInstructionJson
  if (!raw) return ""
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === "object" && "instruction" in parsed) {
      const instruction = (parsed as { instruction: unknown }).instruction
      return typeof instruction === "string" ? instruction.trim() : ""
    }
  } catch {
    // 模板配置非法时不预填，由用户自行填写
  }
  return ""
}

/**
 * 切换目标时决定指令框的新值：当前为空或仍是上一目标的默认指令时换成新目标默认指令，用户已改写的内容保持不变。
 */
export function nextPrefilledInstruction(
  current: string,
  previousDefault: string,
  nextDefault: string
): string {
  const trimmed = current.trim()
  if (trimmed === "" || trimmed === previousDefault) {
    return nextDefault
  }
  return current
}

/** 一键生成的阶段：先生成并采用上游规划，再批量生成交付物。 */
export type OneClickProposalStage = "plan" | "deliverables"

/** 一键生成为生成提议面板预置的草稿；key 变化即视为新的预置。 */
export interface OneClickProposalPreset {
  key: string
  stage: OneClickProposalStage
  items: AigcProjectGenerationProposalItemInput[]
}

/** 交付物对象类型；其余带默认指令的对象视为上游规划。 */
const DELIVERABLE_OBJECT_TYPES = new Set<string>(["image_deliverable", "copy_deliverable"])

function toProposalItem(
  object: AigcProjectObject,
  actionKey: string | null
): AigcProjectGenerationProposalItemInput {
  return {
    targetType: "PROJECT_OBJECT",
    targetKey: object.stableKey,
    actionKey: actionKey ?? undefined,
    generationInstruction: getObjectDefaultInstruction(object),
    dependencyKeys: [],
    requiredContextKeys: []
  }
}

/**
 * 按项目对象的默认指令推导一键生成预置；没有任何带默认指令的对象时返回 null（入口隐藏）。
 *
 * @example
 * const preset = buildOneClickProposalPreset(graph.objects)
 * // 规划未采用 → stage=plan；规划已采用 → stage=deliverables（全部图片页 + 文案）
 */
export function buildOneClickProposalPreset(
  objects: AigcProjectObject[]
): OneClickProposalPreset | null {
  const withDefault = objects.filter((object) => getObjectDefaultInstruction(object) !== "")
  if (withDefault.length === 0) return null
  const pendingPlans = withDefault.filter(
    (object) => !DELIVERABLE_OBJECT_TYPES.has(object.objectType) && object.adoptedVersionId == null
  )
  if (pendingPlans.length > 0) {
    return {
      key: `plan:${pendingPlans.map((object) => object.id).join(",")}`,
      stage: "plan",
      items: pendingPlans.map((object) => toProposalItem(object, object.defaultActionKey))
    }
  }
  const sorted = [...objects].sort((left, right) => left.sortOrder - right.sortOrder)
  const pages = sorted.filter(
    (object) => object.objectType === "image_deliverable" && getObjectDefaultInstruction(object)
  )
  const copies = sorted.filter((object) => object.objectType === "copy_deliverable")
  if (pages.length === 0 && copies.length === 0) return null
  return {
    key: `deliverables:${[...pages, ...copies].map((object) => object.id).join(",")}`,
    stage: "deliverables",
    items: [
      ...pages.map((object) => toProposalItem(object, object.defaultActionKey ?? "image.generate")),
      ...copies.map((object) => toProposalItem(object, object.defaultActionKey))
    ]
  }
}
