/**
 * 一键生成的纯逻辑：自动开启会话判定、冲突识别、提议目标全选与预置条目规整。
 *
 * @example
 * resolveAutostartAction({ autostart: "generate", alreadyTriggered: false, dataReady: true,
 *   available: true }) // "start"
 * isConflictError(new ApiError(409, "busy")) // true
 * @author AaronZZH & Kiro
 */

import { ApiError } from "@/lib/api/errors"
import type {
  AigcProjectGenerationProposal,
  AigcProjectGenerationProposalItemInput
} from "@/lib/api/rest/ai/aigc"

/** 创建项目后跳转工作台携带的查询参数名。 */
export const AUTOSTART_QUERY_KEY = "autostart"
/** 创建后自动开启一键生成会话的查询参数值。 */
export const AUTOSTART_GENERATE = "generate"

export type AutostartAction = "wait" | "start" | "skip"

/**
 * 工作台读取 `autostart=generate` 后的动作：数据未就绪时等待；无可一键生成的对象或无权限时跳过（只清除参数）；
 * 否则开启会话，是否空闲由会话自行等待。已触发过一律不处理，防止重复。
 */
export function resolveAutostartAction(input: {
  autostart: string | null
  alreadyTriggered: boolean
  /** 项目、图谱、进度与权限均已加载 */
  dataReady: boolean
  /** 有权限且存在可一键生成的对象 */
  available: boolean
}): AutostartAction | null {
  if (input.autostart !== AUTOSTART_GENERATE || input.alreadyTriggered) return null
  if (!input.dataReady) return "wait"
  return input.available ? "start" : "skip"
}

/** 是否为项目状态冲突（如已有未完成的生成任务）。 */
export function isConflictError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 409
}

/** 一键生成直接批准提议中的全部目标。 */
export function allProposalItemKeys(proposal: AigcProjectGenerationProposal): string[] {
  return proposal.items.map((item) => item.itemKey)
}

/** 预置条目中是否有图片动作；有则在提议面板展示图片目标的最终提示词预览。 */
export function hasImageActionItem(
  items: Array<Pick<AigcProjectGenerationProposalItemInput, "actionKey">>
): boolean {
  return items.some((item) => item.actionKey?.startsWith("image.") === true)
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
