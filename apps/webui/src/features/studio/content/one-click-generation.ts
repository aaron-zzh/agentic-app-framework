/**
 * 一键生成的纯逻辑：自动开始判定、项目忙碌（409）重试策略与提议目标全选。
 *
 * @example
 * resolveAutostartAction({ autostart: "plan", alreadyTriggered: false, dataReady: true,
 *   presetStage: "plan", hasCurrentTask: false }) // "start"
 * shouldRetryConflict(new ApiError(409, "busy"), 0) // true
 * @author AaronZZH & Kiro
 */

import { ApiError } from "@/lib/api/errors"
import type {
  AigcProjectGenerationProposal,
  AigcProjectGenerationProposalItemInput
} from "@/lib/api/rest/ai/aigc"
import type { OneClickProposalStage } from "./object-default-instruction"

/** 创建项目后跳转工作台携带的查询参数名。 */
export const AUTOSTART_QUERY_KEY = "autostart"
/** 自动开始生成页面规划的查询参数值。 */
export const AUTOSTART_PLAN = "plan"

/** 项目已有未完成任务（409）时的重试间隔（毫秒）。 */
export const CONFLICT_RETRY_INTERVAL_MS = 5000
/** 409 最多重试次数。 */
export const CONFLICT_MAX_RETRIES = 6

export type AutostartAction = "wait" | "start" | "skip"

/**
 * 工作台读取 `autostart=plan` 后的动作：数据未就绪或有进行中的任务时等待；
 * 预置不是规划阶段时跳过（只清除参数）；否则开始。已触发过一律跳过，防止重复。
 */
export function resolveAutostartAction(input: {
  autostart: string | null
  alreadyTriggered: boolean
  /** 图谱与进度均已加载 */
  dataReady: boolean
  presetStage: OneClickProposalStage | null
  hasCurrentTask: boolean
}): AutostartAction | null {
  if (input.autostart !== AUTOSTART_PLAN || input.alreadyTriggered) return null
  if (!input.dataReady) return "wait"
  if (input.presetStage !== "plan") return "skip"
  if (input.hasCurrentTask) return "wait"
  return "start"
}

/** 是否为项目状态冲突（如已有未完成的生成任务）。 */
export function isConflictError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 409
}

/** 第 retriesSoFar 次失败后是否继续重试：只对 409 生效，最多重试 CONFLICT_MAX_RETRIES 次。 */
export function shouldRetryConflict(error: unknown, retriesSoFar: number): boolean {
  return isConflictError(error) && retriesSoFar < CONFLICT_MAX_RETRIES
}

/** 一键生成直接批准提议中的全部目标。 */
export function allProposalItemKeys(proposal: AigcProjectGenerationProposal): string[] {
  return proposal.items.map((item) => item.itemKey)
}

/** 预置条目规整为提议输入：补齐依赖数组并统一为必须确认。 */
export function toProposalItemsInput(
  items: AigcProjectGenerationProposalItemInput[]
): AigcProjectGenerationProposalItemInput[] {
  return items.map((item) => ({
    ...item,
    targetKey: item.targetKey.trim(),
    generationInstruction: item.generationInstruction.trim(),
    dependencyKeys: item.dependencyKeys ?? [],
    requiredContextKeys: item.requiredContextKeys ?? [],
    confirmationPolicy: "REQUIRED"
  }))
}
