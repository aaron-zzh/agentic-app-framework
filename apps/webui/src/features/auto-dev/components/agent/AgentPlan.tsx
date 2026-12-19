/**
 * 规划结果：规划任务提交的草稿任务列表，可一次确认全部
 * @author AaronZZH & Kiro
 */

"use client"

import { ListChecks } from "lucide-react"
import { Button } from "@/components/ui/button"

export interface AgentPlanItem {
  id: number
  seq: number
  title: string
  kindLabel: string
  statusLabel: string
  /** 依赖的任务序号 */
  dependsOn: number[]
  draft: boolean
}

interface AgentPlanProps {
  items: AgentPlanItem[]
  confirming?: boolean
  /** 确认全部草稿，传入草稿任务的 ID */
  onConfirmAll: (draftIds: number[]) => void
  onOpen: (id: number) => void
}

export function AgentPlan({ items, confirming = false, onConfirmAll, onOpen }: AgentPlanProps) {
  const drafts = items.filter((item) => item.draft)
  return (
    <div className="space-y-2 rounded-xl border px-3 py-3 text-sm">
      <div className="flex items-center gap-2 font-medium">
        <ListChecks className="size-4" />
        规划产出 · {items.length} 个任务
      </div>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-muted"
              onClick={() => onOpen(item.id)}
            >
              <span className="shrink-0 text-muted-foreground text-xs">#{item.seq}</span>
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              <span className="shrink-0 text-muted-foreground text-xs">
                {item.kindLabel} · {item.statusLabel}
              </span>
            </button>
            {item.dependsOn.length > 0 ? (
              <p className="px-2 text-muted-foreground text-xs">
                依赖 {item.dependsOn.map((seq) => `#${seq}`).join("、")}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {drafts.length > 0 ? (
        <Button
          className="h-11 w-full"
          disabled={confirming}
          onClick={() => onConfirmAll(drafts.map((item) => item.id))}
        >
          {confirming ? "确认中..." : `确认全部 ${drafts.length} 个草稿`}
        </Button>
      ) : null}
    </div>
  )
}
