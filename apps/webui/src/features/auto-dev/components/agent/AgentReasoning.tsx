/**
 * 助理的推理过程，默认折叠，只露出开头一行
 * @author AaronZZH & Kiro
 */

"use client"

import { Brain, ChevronRight } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"

interface AgentReasoningProps {
  text: string
}

export function AgentReasoning({ text }: AgentReasoningProps) {
  const preview = text.trim().split("\n")[0]
  return (
    <Collapsible className="rounded-xl border border-dashed px-3 py-2 text-sm">
      <CollapsibleTrigger className="group flex w-full items-center gap-2 text-left text-muted-foreground">
        <Brain className="size-4 shrink-0" />
        <span className="shrink-0">思考过程</span>
        <span className="min-w-0 flex-1 truncate text-xs opacity-70">{preview}</span>
        <ChevronRight className="size-4 shrink-0 transition-transform group-data-[panel-open]:rotate-90" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground text-xs">{text}</p>
      </CollapsibleContent>
    </Collapsible>
  )
}
