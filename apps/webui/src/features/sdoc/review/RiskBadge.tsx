/**
 * 风险标签（AAF-144 #14418）：只图标形态（页卡，带 aria-label 与 Tooltip：名称 + 说明）与图标 + 名称形态（属性区）。
 *
 * @example
 * <RiskBadge risk={{ code: "JARGON", note: "RAG 未解释" }} compact />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import type { PageRisk } from "../presentation/review"
import { RISK_META, TONE_BG, TONE_TEXT } from "./risk-meta"

export function RiskBadge({ risk, compact = false }: { risk: PageRisk; compact?: boolean }) {
  const meta = RISK_META[risk.code]
  const Icon = meta.icon
  if (compact) {
    const label = risk.note ? `${meta.name}：${risk.note}` : meta.name
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              role="img"
              aria-label={label}
              className={cn("inline-flex", TONE_TEXT[meta.tone])}
            />
          }
        >
          <Icon className="size-3.5" aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    )
  }
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-xs",
        TONE_TEXT[meta.tone],
        TONE_BG[meta.tone]
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {meta.name}
    </span>
  )
}
