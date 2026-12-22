/**
 * 讲稿风险的名称、图标与色调（AAF-144 #14418，见 ui-design.md「风险标签」）：页卡、属性区与以后的剪辑页签共用。
 * 颜色从不单独表达含义，始终配图标。
 *
 * @author AaronZZH & Kiro
 */

import { BookOpenText, EyeOff, type LucideIcon, ShieldAlert, Timer, Unlink } from "lucide-react"
import type { PageRiskCode } from "../presentation/review"

export type RiskTone = "danger" | "warning" | "info"

export interface RiskMeta {
  name: string
  icon: LucideIcon
  tone: RiskTone
}

export const RISK_META: Record<PageRiskCode, RiskMeta> = {
  FABRICATION: { name: "疑似编造", icon: ShieldAlert, tone: "danger" },
  UNREADABLE: { name: "页面不清", icon: EyeOff, tone: "warning" },
  JARGON: { name: "术语未解释", icon: BookOpenText, tone: "info" },
  ABRUPT: { name: "衔接突兀", icon: Unlink, tone: "warning" },
  OVERTIME: { name: "超时", icon: Timer, tone: "warning" }
}

/** 色调 → 前景色（亮 / 暗） */
export const TONE_TEXT: Record<RiskTone | "success", string> = {
  danger: "text-red-600 dark:text-red-400",
  warning: "text-amber-600 dark:text-amber-400",
  info: "text-sky-600 dark:text-sky-400",
  success: "text-emerald-600 dark:text-emerald-400"
}

/** 色调 → 名称形态的底色 */
export const TONE_BG: Record<RiskTone | "success", string> = {
  danger: "bg-red-500/10",
  warning: "bg-amber-500/10",
  info: "bg-sky-500/10",
  success: "bg-emerald-500/10"
}

export function riskName(code: PageRiskCode): string {
  return RISK_META[code].name
}
