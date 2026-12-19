/**
 * 授权请求：展示 agent 要做的事，等人选择允许一次或拒绝一次。
 *
 * 只提供一次性的选项，「总是」类选项不显示，后端也不接受。按钮高度适合手机触控。
 * @author AaronZZH & Kiro
 */

"use client"

import { Check, ShieldAlert, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { PermissionPayload } from "@/lib/api/rest/auto-dev/types"
import { cn } from "@/lib/utils/cn"

const KIND_LABEL: Record<string, string> = {
  FS_READ: "读取文件",
  FS_WRITE: "写入文件",
  SHELL: "执行命令",
  MCP: "调用工具",
  TURN_APPROVAL: "审阅本轮改动"
}

const DECIDER_LABEL: Record<string, string> = {
  RULE: "规则自动",
  SYSTEM: "系统"
}

interface AgentPermissionProps {
  payload: PermissionPayload
  /** 提交中，禁用按钮避免重复点击 */
  submitting?: boolean
  onDecide: (optionId: string) => void
}

export function AgentPermission({ payload, submitting = false, onDecide }: AgentPermissionProps) {
  const pending = payload.decision === "PENDING"
  const allow = payload.options.find((option) => option.kind === "allow_once")
  const reject = payload.options.find((option) => option.kind === "reject_once")
  const label = KIND_LABEL[payload.kind] ?? payload.kind

  return (
    <div
      className={cn(
        "space-y-3 rounded-xl border px-3 py-3 text-sm",
        pending ? "border-amber-500/50 bg-amber-500/5" : "bg-card"
      )}
    >
      <div className="flex items-center gap-2">
        <ShieldAlert
          className={cn("size-4", pending ? "text-amber-500" : "text-muted-foreground")}
        />
        <span className="font-medium">请求授权 · {label}</span>
        {pending ? null : (
          <Badge variant="outline" className="ml-auto">
            {payload.decision === "ALLOWED" ? "已允许" : "已拒绝"} ·{" "}
            {DECIDER_LABEL[payload.decidedBy ?? ""] ?? "人工"}
          </Badge>
        )}
      </div>
      {payload.title ? <p className="break-words">{payload.title}</p> : null}
      {payload.resource ? (
        <pre className="max-h-40 overflow-auto rounded-lg bg-muted p-2 text-xs">
          {payload.resource}
        </pre>
      ) : null}
      {payload.files && payload.files.length > 0 ? (
        <ul className="max-h-32 space-y-0.5 overflow-auto text-muted-foreground text-xs">
          {payload.files.map((file) => (
            <li key={file} className="break-all">
              {file}
            </li>
          ))}
        </ul>
      ) : null}
      {payload.reason ? <p className="text-muted-foreground text-xs">{payload.reason}</p> : null}
      {pending ? (
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="h-11 flex-1"
            disabled={submitting || !reject}
            onClick={() => reject && onDecide(reject.optionId)}
          >
            <X />
            拒绝一次
          </Button>
          <Button
            className="h-11 flex-1"
            disabled={submitting || !allow}
            onClick={() => allow && onDecide(allow.optionId)}
          >
            <Check />
            允许一次
          </Button>
        </div>
      ) : null}
    </div>
  )
}
