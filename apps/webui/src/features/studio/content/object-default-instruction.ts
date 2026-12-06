/**
 * 项目对象默认生成指令：读取蓝图对象模板预留的 userInstruction，供生成入口预填；
 * 并按对象 semanticRole / outputContract 推导一键生成预置、规划对象与自动默认采用判断。
 *
 * @example
 * const instruction = getObjectDefaultInstruction(object) // 未配置时返回空字符串
 * @author AaronZZH & Kiro
 */

import type {
  AigcObjectReadiness,
  AigcProjectGenerationProposalItemInput,
  AigcProjectObject,
  AigcProjectRelation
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

/** 判定一键生成阶段所需的对象字段。 */
type OneClickObject = Pick<
  AigcProjectObject,
  "semanticRole" | "outputContract" | "userInstructionJson" | "defaultActionKey"
>

/** 对象带默认指令且声明了默认动作，才能进入一键生成预置。 */
function hasDefaultGeneration(object: OneClickObject): boolean {
  return object.defaultActionKey != null && getObjectDefaultInstruction(object) !== ""
}

/** 一键规划对象：WORKING_ARTIFACT，带默认指令与默认动作。 */
export function isOneClickPlanObject(object: OneClickObject): boolean {
  return object.semanticRole === "WORKING_ARTIFACT" && hasDefaultGeneration(object)
}

/** 一键交付物：DELIVERABLE 且不是组合清单（COMPOSITE_MANIFEST），带默认指令与默认动作。 */
export function isOneClickDeliverableObject(object: OneClickObject): boolean {
  return (
    object.semanticRole === "DELIVERABLE" &&
    object.outputContract !== "COMPOSITE_MANIFEST" &&
    hasDefaultGeneration(object)
  )
}

function bySortOrder(left: AigcProjectObject, right: AigcProjectObject): number {
  return left.sortOrder - right.sortOrder
}

function toProposalItem(object: AigcProjectObject): AigcProjectGenerationProposalItemInput {
  return {
    targetType: "PROJECT_OBJECT",
    targetKey: object.stableKey,
    actionKey: object.defaultActionKey ?? undefined,
    generationInstruction: getObjectDefaultInstruction(object),
    dependencyKeys: [],
    requiredContextKeys: []
  }
}

/**
 * 推导一键生成预置：存在未采用的规划对象时为规划阶段，否则为交付物阶段；两者皆无时返回 null（入口隐藏）。
 *
 * @example
 * const preset = buildOneClickProposalPreset(graph.objects)
 * // 规划未采用 → stage=plan；规划已采用 → stage=deliverables
 */
export function buildOneClickProposalPreset(
  objects: AigcProjectObject[]
): OneClickProposalPreset | null {
  const pendingPlans = objects
    .filter((object) => isOneClickPlanObject(object) && object.adoptedVersionId == null)
    .sort(bySortOrder)
  if (pendingPlans.length > 0) {
    return {
      key: `plan:${pendingPlans.map((object) => object.id).join(",")}`,
      stage: "plan",
      items: pendingPlans.map(toProposalItem)
    }
  }
  return buildDeliverablesProposalPreset(objects)
}

/**
 * 交付物阶段预置：全部一键交付物按 sortOrder 排序；没有交付物时返回 null。
 * 规划刚被采用、图谱缓存尚未刷新时也可直接使用（只依赖对象模板字段）。
 */
export function buildDeliverablesProposalPreset(
  objects: AigcProjectObject[]
): OneClickProposalPreset | null {
  const deliverables = objects.filter(isOneClickDeliverableObject).sort(bySortOrder)
  if (deliverables.length === 0) return null
  return {
    key: `deliverables:${deliverables.map((object) => object.id).join(",")}`,
    stage: "deliverables",
    items: deliverables.map(toProposalItem)
  }
}

/**
 * 交付物依赖的规划对象：WORKING_ARTIFACT，且有一键交付物依赖它。
 * 依赖关系取服务端 readiness 的 dependencyObjectIds，以及图谱中与交付物相连的关系。
 *
 * @example
 * const planIds = findDeliverablePlanObjectIds(graph.objects, graph.relations, readiness)
 */
export function findDeliverablePlanObjectIds(
  objects: Array<Pick<AigcProjectObject, "id"> & OneClickObject>,
  relations: Array<Pick<AigcProjectRelation, "sourceObjectId" | "targetObjectId">>,
  readiness: Array<Pick<AigcObjectReadiness, "projectObjectId" | "dependencyObjectIds">>
): Set<number> {
  const planCandidateIds = new Set(
    objects
      .filter((object) => object.semanticRole === "WORKING_ARTIFACT")
      .map((object) => object.id)
  )
  const deliverableIds = new Set(
    objects.filter(isOneClickDeliverableObject).map((object) => object.id)
  )
  const planIds = new Set<number>()
  for (const item of readiness) {
    if (!deliverableIds.has(item.projectObjectId)) continue
    for (const dependencyId of item.dependencyObjectIds) {
      if (planCandidateIds.has(dependencyId)) planIds.add(dependencyId)
    }
  }
  for (const relation of relations) {
    if (
      planCandidateIds.has(relation.sourceObjectId) &&
      deliverableIds.has(relation.targetObjectId)
    ) {
      planIds.add(relation.sourceObjectId)
    }
    if (
      planCandidateIds.has(relation.targetObjectId) &&
      deliverableIds.has(relation.sourceObjectId)
    ) {
      planIds.add(relation.targetObjectId)
    }
  }
  return planIds
}

/** 自动默认采用的决策方式值。 */
export const AUTO_DEFAULT_DECISION_MODE = "AUTO_DEFAULT"

/** 版本是否为自动默认采用；替换这类版本无需填写原因。 */
export function isAutoDefaultDecision(
  version: { decisionMode?: string | null } | null | undefined
): boolean {
  return version?.decisionMode === AUTO_DEFAULT_DECISION_MODE
}
