/**
 * 开发模式的调试弹窗：列出智能文档调试日志（模块、组件、绑定、动作），最新的在上；有告警时按钮带数字。
 * 只由外壳在开发模式渲染，生产环境不挂载。按钮在助理按钮上方，按右栏宽度与底栏高度避让。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Bug } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"
import { type SdocDebugEntry, useSdocDebugStore } from "../runtime/debug-log"

function formatTime(at: number): string {
  return new Date(at).toLocaleTimeString("zh-CN", { hour12: false })
}

function formatDetail(detail: unknown): string {
  try {
    return JSON.stringify(detail, null, 2)
  } catch {
    return String(detail)
  }
}

function EntryRow({ entry }: { entry: SdocDebugEntry }) {
  return (
    <li className="space-y-1 border-b px-3 py-2 last:border-b-0">
      <div className="flex items-center gap-2 text-xs">
        <span className="text-muted-foreground tabular-nums">{formatTime(entry.at)}</span>
        <Badge variant={entry.level === "warn" ? "destructive" : "secondary"}>{entry.source}</Badge>
      </div>
      <p className={cn("break-all text-xs", entry.level === "warn" && "text-destructive")}>
        {entry.message}
      </p>
      {entry.detail !== undefined && (
        <pre className="max-h-32 overflow-auto rounded bg-muted p-2 font-mono text-[11px] leading-snug">
          {formatDetail(entry.detail)}
        </pre>
      )}
    </li>
  )
}

export function SdocDebugPanel() {
  const entries = useSdocDebugStore((s) => s.entries)
  const clear = useSdocDebugStore((s) => s.clear)
  const warnCount = entries.filter((entry) => entry.level === "warn").length

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            aria-label="调试日志（仅开发模式）"
            title="调试日志（仅开发模式）"
            className="fixed z-40 size-9 rounded-full bg-background/80 shadow backdrop-blur"
            style={{
              right: "calc(var(--cockpit-aside-width, 0px) + 1.375rem)",
              bottom: "calc(var(--cockpit-panel-height, 0px) + 4.5rem)"
            }}
          />
        }
      >
        <Bug className="size-4" />
        {warnCount > 0 && (
          <span className="absolute -top-1 -right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] text-white">
            {warnCount > 99 ? "99+" : warnCount}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent side="left" align="end" className="w-96 p-0">
        <header className="flex items-center justify-between border-b px-3 py-2">
          <span className="font-medium text-sm">调试日志</span>
          <span className="flex items-center gap-2">
            <span className="text-muted-foreground text-xs">仅开发模式 · {entries.length} 条</span>
            <Button variant="ghost" size="sm" disabled={entries.length === 0} onClick={clear}>
              清空
            </Button>
          </span>
        </header>
        <ScrollArea className="max-h-[60vh]">
          {entries.length === 0 ? (
            <p className="p-4 text-center text-muted-foreground text-xs">暂无日志</p>
          ) : (
            <ul>
              {entries.map((entry) => (
                <EntryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}
