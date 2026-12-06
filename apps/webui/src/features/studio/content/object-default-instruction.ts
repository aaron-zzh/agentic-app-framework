/**
 * 项目对象默认生成指令：读取蓝图对象模板预留的 userInstruction，供生成入口预填；
 * 并提供一键生成预置草稿类型与自动默认采用判断。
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

/** 一键生成为生成提议面板预置的草稿；key 变化即视为新的预置。 */
export interface OneClickProposalPreset {
  key: string
  items: AigcProjectGenerationProposalItemInput[]
}

/** 自动默认采用的决策方式值。 */
export const AUTO_DEFAULT_DECISION_MODE = "AUTO_DEFAULT"

/** 版本是否为自动默认采用；替换这类版本无需填写原因。 */
export function isAutoDefaultDecision(
  version: { decisionMode?: string | null } | null | undefined
): boolean {
  return version?.decisionMode === AUTO_DEFAULT_DECISION_MODE
}
