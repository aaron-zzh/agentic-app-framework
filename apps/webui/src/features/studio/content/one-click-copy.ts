/**
 * 一键生成相关提示文案：按对象显示名与预置阶段拼装，不写死具体项目模板的对象类型。
 *
 * @example
 * oneClickStartedMessage(preset, graph.objects) // "已开始生成「页面规划」，可在任务面板查看进度"
 * oneClickButtonLabel("deliverables") // "一键生成交付物"
 * @author AaronZZH & Kiro
 */

import type { AigcProjectObject } from "@/lib/api/rest/ai/aigc"
import type { OneClickProposalPreset, OneClickProposalStage } from "./object-default-instruction"

/** 没有可一键生成的交付物时的提示。 */
export const ONE_CLICK_NO_DELIVERABLES_MESSAGE = "项目模板没有可一键生成的交付物"

/** 对象显示名：优先标题，缺省用 stableKey。 */
export function objectDisplayName(object: Pick<AigcProjectObject, "title" | "stableKey">): string {
  return object.title?.trim() || object.stableKey
}

/** 一键生成启动成功的提示；规划阶段列出规划对象名，交付物阶段给出数量。 */
export function oneClickStartedMessage(
  preset: Pick<OneClickProposalPreset, "stage" | "items">,
  objects: Array<Pick<AigcProjectObject, "title" | "stableKey">>
): string {
  if (preset.stage === "deliverables") {
    return `已开始生成 ${preset.items.length} 项交付物，未设确认门的结果将默认采用首个候选`
  }
  const names = preset.items.map((item) => {
    const target = objects.find((object) => object.stableKey === item.targetKey)
    return target ? objectDisplayName(target) : item.targetKey
  })
  return `已开始生成「${names.join("、")}」，可在任务面板查看进度`
}

/** 一键生成启动中的提示标题。 */
export function oneClickRunningTitle(stage: OneClickProposalStage | null): string {
  return stage === "plan" ? "正在开始生成规划…" : "正在开始生成交付物…"
}

/** 工作台一键生成按钮文案。 */
export function oneClickButtonLabel(stage: OneClickProposalStage): string {
  return stage === "plan" ? "一键生成规划" : "一键生成交付物"
}

/** 规划对象采用即确认并生成交付物的按钮文案。 */
export function planConfirmButtonLabel(
  object: Pick<AigcProjectObject, "title" | "stableKey">
): string {
  return `确认「${objectDisplayName(object)}」并生成交付物`
}

/** 规划对象采用成功、即将生成交付物的提示。 */
export function planConfirmedMessage(
  object: Pick<AigcProjectObject, "title" | "stableKey">
): string {
  return `已确认「${objectDisplayName(object)}」，正在开始生成交付物`
}
