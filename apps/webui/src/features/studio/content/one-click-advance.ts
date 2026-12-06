/**
 * 一键生成按依赖分批推进的判定纯函数：只读服务端 readiness，不在前端重算依赖图。
 *
 * <p>范围 = 有默认动作与默认指令、`WORKING_ARTIFACT` / `DELIVERABLE`、非组合清单、非 `EXCLUDED` 的对象；
 * 下一批 = 范围内未采用、readiness 为 `READY` / `AWAITING_CONFIRMATION` 且允许其默认动作、本会话未以相同输入尝试过的对象。
 * 项目有当前 Task 或范围内有 `ACTIVE_RUN` 时为忙碌；空闲且下一批为空时归类停止原因。
 *
 * @example
 * const advance = resolveOneClickAdvance({ objects: graph.objects, readiness, hasCurrentTask: false,
 *   attemptedKeys: new Set() })
 * if (advance.kind === "start") propose(advance.batch.items)
 * @author AaronZZH & Kiro
 */

import type {
  AigcObjectReadiness,
  AigcProjectGenerationProposalItemInput,
  AigcProjectObject
} from "@/lib/api/rest/ai/aigc"
import { getObjectDefaultInstruction } from "./object-default-instruction"

export interface OneClickBatch {
  key: string
  objectIds: number[]
  items: AigcProjectGenerationProposalItemInput[]
}

export interface OneClickStopReasons {
  /** 有待决候选、需要用户确认采用的对象 */
  awaitingAdoption: number[]
  /** 阻塞范围内对象、需要用户提供内容的上游对象 */
  needsInput: number[]
  /** 缺少必需项目上下文的对象及服务端原因 */
  needsContext: Array<{ objectId: number; reason: string }>
  /** 以相同输入尝试过仍未产生候选的对象 */
  failed: number[]
}

export type OneClickAdvance =
  | { kind: "busy" }
  | { kind: "start"; batch: OneClickBatch }
  | { kind: "stopped"; reasons: OneClickStopReasons }
  | { kind: "done" }

/** 判定一键生成范围所需的对象字段。 */
export type OneClickObject = Pick<
  AigcProjectObject,
  "semanticRole" | "outputContract" | "userInstructionJson" | "defaultActionKey" | "contractRole"
>

const ADVANCEABLE_STATES = new Set<AigcObjectReadiness["state"]>(["READY", "AWAITING_CONFIRMATION"])

/** 对象是否属于一键生成范围；OPTIONAL 对象有默认指令即纳入。 */
export function isOneClickEligible(object: OneClickObject): boolean {
  return (
    object.defaultActionKey != null &&
    getObjectDefaultInstruction(object) !== "" &&
    (object.semanticRole === "WORKING_ARTIFACT" || object.semanticRole === "DELIVERABLE") &&
    object.outputContract !== "COMPOSITE_MANIFEST" &&
    object.contractRole !== "EXCLUDED"
  )
}

/**
 * 对象尝试键：对象 id + 上游输入版本（升序）。上游被替换采用后输入变化，视为新输入可再次自动生成。
 *
 * @example
 * oneClickAttemptKey(5, { inputVersions: [{ objectVersionId: 9 }, { objectVersionId: 3 }] }) // "5:3,9"
 */
export function oneClickAttemptKey(
  objectId: number,
  readiness: Pick<AigcObjectReadiness, "inputVersions"> | undefined
): string {
  const versions = (readiness?.inputVersions ?? [])
    .map((input) => input.objectVersionId)
    .sort((left, right) => left - right)
  return `${objectId}:${versions.join(",")}`
}

/** 对象的一键生成提议条目：默认动作 + 默认指令。 */
export function toOneClickProposalItem(
  object: AigcProjectObject
): AigcProjectGenerationProposalItemInput {
  return {
    targetType: "PROJECT_OBJECT",
    targetKey: object.stableKey,
    actionKey: object.defaultActionKey ?? undefined,
    generationInstruction: getObjectDefaultInstruction(object),
    dependencyKeys: [],
    requiredContextKeys: []
  }
}

function bySortOrder(left: AigcProjectObject, right: AigcProjectObject): number {
  return left.sortOrder - right.sortOrder || left.id - right.id
}

/** 停止原因是否为空（没有任何可提示的原因）。 */
export function isEmptyStopReasons(reasons: OneClickStopReasons): boolean {
  return (
    reasons.awaitingAdoption.length === 0 &&
    reasons.needsInput.length === 0 &&
    reasons.needsContext.length === 0 &&
    reasons.failed.length === 0
  )
}

/** 停止后会话是否仍需保持开启：存在用户处理后即可继续推进的原因（确认、提供、补上下文）。 */
export function shouldKeepSessionOpen(reasons: OneClickStopReasons): boolean {
  return (
    reasons.awaitingAdoption.length > 0 ||
    reasons.needsInput.length > 0 ||
    reasons.needsContext.length > 0
  )
}

/**
 * 计算一键生成的下一步：忙碌、开始下一批、停止（附原因）或全部完成。
 *
 * @example
 * resolveOneClickAdvance({ objects, readiness, hasCurrentTask: true, attemptedKeys: new Set() })
 * // { kind: "busy" }
 */
export function resolveOneClickAdvance(input: {
  objects: AigcProjectObject[]
  readiness: AigcObjectReadiness[]
  hasCurrentTask: boolean
  attemptedKeys: ReadonlySet<string>
}): OneClickAdvance {
  if (input.hasCurrentTask) return { kind: "busy" }
  const readinessById = new Map(input.readiness.map((item) => [item.projectObjectId, item]))
  const objectsById = new Map(input.objects.map((object) => [object.id, object]))
  const scope = input.objects.filter(isOneClickEligible).sort(bySortOrder)
  const scopeIds = new Set(scope.map((object) => object.id))
  if (scope.some((object) => readinessById.get(object.id)?.state === "ACTIVE_RUN")) {
    return { kind: "busy" }
  }

  const advanceable: AigcProjectObject[] = []
  const failed: number[] = []
  for (const object of scope) {
    const readiness = readinessById.get(object.id)
    if (
      object.adoptedVersionId != null ||
      readiness === undefined ||
      !ADVANCEABLE_STATES.has(readiness.state) ||
      object.defaultActionKey == null ||
      !readiness.allowedActions.includes(object.defaultActionKey)
    ) {
      continue
    }
    if (input.attemptedKeys.has(oneClickAttemptKey(object.id, readiness))) {
      failed.push(object.id)
    } else {
      advanceable.push(object)
    }
  }

  if (advanceable.length > 0) {
    const attemptKeys = advanceable
      .map((object) => oneClickAttemptKey(object.id, readinessById.get(object.id)))
      .sort()
    return {
      kind: "start",
      batch: {
        key: attemptKeys.join("|"),
        objectIds: advanceable.map((object) => object.id),
        items: advanceable.map(toOneClickProposalItem)
      }
    }
  }

  const awaitingAdoption: number[] = []
  const needsInput: number[] = []
  const needsContext: Array<{ objectId: number; reason: string }> = []
  const pushUnique = (list: number[], id: number) => {
    if (!list.includes(id)) list.push(id)
  }
  for (const object of scope) {
    const readiness = readinessById.get(object.id)
    if (!readiness) continue
    if (readiness.state === "PENDING_CANDIDATE") {
      pushUnique(awaitingAdoption, object.id)
    } else if (readiness.state === "BLOCKED_BY_CONTEXT") {
      needsContext.push({
        objectId: object.id,
        reason: readiness.blockedReason ?? "缺少必需的项目上下文"
      })
    } else if (readiness.state === "BLOCKED_BY_DEPENDENCY") {
      // 只提示范围外、尚未采用的上游；范围内上游自身会归入其他原因
      for (const dependencyId of readiness.dependencyObjectIds) {
        if (scopeIds.has(dependencyId)) continue
        const dependency = objectsById.get(dependencyId)
        if (!dependency || dependency.adoptedVersionId != null) continue
        if (readinessById.get(dependencyId)?.state === "PENDING_CANDIDATE") {
          pushUnique(awaitingAdoption, dependencyId)
        } else {
          pushUnique(needsInput, dependencyId)
        }
      }
    }
  }

  const reasons: OneClickStopReasons = { awaitingAdoption, needsInput, needsContext, failed }
  if (
    isEmptyStopReasons(reasons) &&
    scope.every(
      (object) =>
        object.adoptedVersionId != null &&
        readinessById.get(object.id)?.state !== "PENDING_CANDIDATE"
    )
  ) {
    return { kind: "done" }
  }
  return { kind: "stopped", reasons }
}
