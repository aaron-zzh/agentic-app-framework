/**
 * 验证结果：逐条列出验证命令的执行情况，展开看输出
 * @author AaronZZH & Kiro
 */

"use client"

import { CheckCircle2, ChevronRight, XCircle } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { VerifyPayload } from "@/lib/api/rest/auto-dev/types"

interface AgentVerifyResultProps {
  payload: VerifyPayload
}

export function AgentVerifyResult({ payload }: AgentVerifyResultProps) {
  return (
    <div className="space-y-2 rounded-xl border px-3 py-3 text-sm">
      <div className="flex items-center gap-2 font-medium">
        {payload.passed ? (
          <CheckCircle2 className="size-4 text-emerald-500" />
        ) : (
          <XCircle className="size-4 text-red-500" />
        )}
        {payload.passed ? "验证通过" : "验证未通过"}
      </div>
      <ul className="space-y-1.5">
        {payload.steps.map((step) => {
          const passed = step.exitCode === 0 && !step.timedOut
          return (
            <li key={step.command}>
              <Collapsible>
                <CollapsibleTrigger className="group flex w-full items-center gap-2 text-left">
                  {passed ? (
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                  ) : (
                    <XCircle className="size-4 shrink-0 text-red-500" />
                  )}
                  <code className="min-w-0 flex-1 truncate text-xs">{step.command}</code>
                  <span className="shrink-0 text-muted-foreground text-xs">
                    {step.timedOut ? "超时" : `${(step.durationMillis / 1000).toFixed(1)}s`}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]:rotate-90" />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <pre className="mt-1.5 max-h-64 overflow-auto rounded-lg bg-muted p-2 text-xs">
                    {step.output || "（无输出）"}
                  </pre>
                </CollapsibleContent>
              </Collapsible>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
