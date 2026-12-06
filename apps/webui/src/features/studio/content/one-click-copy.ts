/**
 * 一键生成相关提示文案：按批次对象名与停止原因拼装，不写死具体项目模板的对象类型。
 *
 * @example
 * oneClickBatchMessage(batch.objectIds, graph.objects) // "已开始生成「页面规划」，采用后将按依赖自动继续"
 * oneClickStopLines(reasons, graph.objects) // [{ kind: "awaitingAdoption", text: "等待确认：创意方向", ... }]
 * @author AaronZZH & Kiro
 */

import type {
  AigcProjectGenerationProposalItemInput,
  AigcProjectObject
} from "@/lib/api/rest/ai/aigc"
import type { OneClickStopReasons } from "./one-click-advance"

type NamedObject = Pick<AigcProjectObject, "id" | "title" | "stableKey">

/** 单条提示最多列出的对象名数量，超出用“等 N 项”概括。 */
const MAX_LISTED_NAMES = 4

/** 一键生成按钮文案。 */
export const ONE_CLICK_BUTTON_LABEL = "一键生成"
/** 会话开启时采用候选的按钮文案。 */
export const ONE_CLICK_ADOPT_LABEL = "采用并继续生成"
/** 会话开启时采用按钮的说明。 */
export const ONE_CLICK_ADOPT_HINT = "采用后将自动生成依赖它的内容"
/** 全部完成时的提示。 */
export const ONE_CLICK_DONE_MESSAGE = "全部内容已生成并采用，可以完成交付"

/** 对象显示名：优先标题，缺省用 stableKey。 */
export function objectDisplayName(object: Pick<AigcProjectObject, "title" | "stableKey">): string {
  return object.title?.trim() || object.stableKey
}

/** 按 id 列出对象显示名，找不到的对象用 `#id`；超出上限时概括为“等 N 项”。 */
export function objectNamesText(ids: number[], objects: NamedObject[]): string {
  const names = ids.map((id) => {
    const target = objects.find((object) => object.id === id)
    return target ? objectDisplayName(target) : `#${id}`
  })
  if (names.length <= MAX_LISTED_NAMES) return names.join("、")
  return `${names.slice(0, MAX_LISTED_NAMES).join("、")} 等 ${names.length} 项`
}

/** 本批开始生成的提示。 */
export function oneClickBatchMessage(objectIds: number[], objects: NamedObject[]): string {
  return `已开始生成「${objectNamesText(objectIds, objects)}」，采用后将按依赖自动继续`
}

/** 本批提议创建中的提示标题。 */
export function oneClickProposingTitle(objectIds: number[], objects: NamedObject[]): string {
  return `正在开始生成「${objectNamesText(objectIds, objects)}」…`
}

/** 生成提议面板载入一键预置时的说明。 */
export function oneClickPresetDescription(
  items: Array<Pick<AigcProjectGenerationProposalItemInput, "targetKey">>,
  objects: Array<Pick<AigcProjectObject, "title" | "stableKey">>,
  withImagePreview: boolean
): string {
  const names = items.map((item) => {
    const target = objects.find((object) => object.stableKey === item.targetKey)
    return target ? objectDisplayName(target) : item.targetKey
  })
  const listed =
    names.length <= MAX_LISTED_NAMES
      ? names.join("、")
      : `${names.slice(0, MAX_LISTED_NAMES).join("、")}…`
  const base = `已按项目模板预填本批 ${items.length} 项生成指令（${listed}），确认后创建提议并启动；采用后将按依赖自动继续。`
  return withImagePreview
    ? `${base}可展开查看图片目标的最终提示词；预览报错的目标需修正或移除。`
    : base
}

export type OneClickStopKind = keyof OneClickStopReasons

export interface OneClickStopLine {
  kind: OneClickStopKind
  text: string
  /** 原因涉及的对象；入口操作打开其中首个对象（缺少上下文时入口为项目简报） */
  objectIds: number[]
}

/** 停止原因按“等待确认、需要提供、缺少上下文、生成失败”顺序列出。 */
export function oneClickStopLines(
  reasons: OneClickStopReasons,
  objects: NamedObject[]
): OneClickStopLine[] {
  const lines: OneClickStopLine[] = []
  if (reasons.awaitingAdoption.length > 0) {
    lines.push({
      kind: "awaitingAdoption",
      text: `等待确认：${objectNamesText(reasons.awaitingAdoption, objects)}`,
      objectIds: reasons.awaitingAdoption
    })
  }
  if (reasons.needsInput.length > 0) {
    lines.push({
      kind: "needsInput",
      text: `需要提供：${objectNamesText(reasons.needsInput, objects)}`,
      objectIds: reasons.needsInput
    })
  }
  if (reasons.needsContext.length > 0) {
    const ids = reasons.needsContext.map((item) => item.objectId)
    const reasonsText = [...new Set(reasons.needsContext.map((item) => item.reason))].join("；")
    lines.push({
      kind: "needsContext",
      text: `缺少上下文：${objectNamesText(ids, objects)}（${reasonsText}）`,
      objectIds: ids
    })
  }
  if (reasons.failed.length > 0) {
    lines.push({
      kind: "failed",
      text: `未能生成：${objectNamesText(reasons.failed, objects)}`,
      objectIds: reasons.failed
    })
  }
  return lines
}
