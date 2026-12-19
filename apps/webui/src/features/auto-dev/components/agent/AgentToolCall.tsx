/**
 * 一次工具调用：标题、状态，展开后看入参与输出
 * @author AaronZZH & Kiro
 */

"use client"

import {
  CheckCircle2,
  ChevronRight,
  FileText,
  Loader2,
  Pencil,
  Terminal,
  Wrench,
  XCircle
} from "lucide-react"
import type { ReactNode } from "react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { ToolCallPayload } from "@/lib/api/rest/auto-dev/types"

/** 展示时保留的最大字符数，更长的内容截断，避免一次渲染过大的输出 */
const MAX_DISPLAY_CHARS = 4000

interface AgentToolCallProps {
  payload: ToolCallPayload
}

const KIND_ICON: Record<string, ReactNode> = {
  execute: <Terminal className="size-4" />,
  edit: <Pencil className="size-4" />,
  read: <FileText className="size-4" />
}

function StatusIcon({ status }: { status?: string }) {
  switch (status) {
    case "completed":
      return <CheckCircle2 className="size-4 text-emerald-500" />
    case "failed":
      return <XCircle className="size-4 text-red-500" />
    default:
      return <Loader2 className="size-4 animate-spin text-blue-500" />
  }
}

function format(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2)
  return text.length <= MAX_DISPLAY_CHARS ? text : `${text.slice(0, MAX_DISPLAY_CHARS)}…`
}

function Block({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null) {
    return null
  }
  return (
    <div className="space-y-1">
      <p className="text-muted-foreground text-xs">{label}</p>
      <pre className="max-h-64 overflow-auto rounded-lg bg-muted p-2 text-xs">{format(value)}</pre>
    </div>
  )
}

export function AgentToolCall({ payload }: AgentToolCallProps) {
  const icon = KIND_ICON[payload.kind ?? ""] ?? <Wrench className="size-4" />
  const hasDetail = payload.input !== undefined || payload.output !== undefined
  return (
    <Collapsible className="rounded-xl border px-3 py-2 text-sm">
      <CollapsibleTrigger
        className="group flex w-full items-center gap-2 text-left"
        disabled={!hasDetail}
      >
        <span className="shrink-0 text-muted-foreground">{icon}</span>
        <span className="min-w-0 flex-1 truncate">{payload.title ?? payload.toolCallId}</span>
        <StatusIcon status={payload.status} />
        {hasDetail ? (
          <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]:rotate-90" />
        ) : null}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-2 space-y-2">
          <Block label="入参" value={payload.input} />
          <Block label="输出" value={payload.output} />
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
