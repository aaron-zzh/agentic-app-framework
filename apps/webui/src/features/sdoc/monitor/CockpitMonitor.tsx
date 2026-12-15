/**
 * 监控模块：挂在底栏，标题栏显示焦点画板的文档名称，正文为助理进行中的任务及状态（随任务事件刷新）；消息与运行状态待接入。
 * 标题栏的关闭按钮收起底栏。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { FileText, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ActiveTaskList } from "@/features/sdoc/monitor/ActiveTaskList"
import { useFocusedDoc } from "@/features/sdoc/workspace/use-focused-doc"
import { useCockpitStore } from "../shell/store"

export function CockpitMonitor() {
  const setPanelOpen = useCockpitStore((s) => s.setPanelOpen)
  const { doc } = useFocusedDoc()

  return (
    <section aria-label="监控" className="flex h-full min-h-0 flex-col">
      <header className="flex h-9 shrink-0 items-center justify-between border-b px-3">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="shrink-0 font-medium text-sm">监控</h2>
          <span className="flex min-w-0 items-center gap-1 text-muted-foreground text-xs">
            <FileText className="size-3.5 shrink-0" />
            <span className="truncate">{doc?.title ?? "空画板"}</span>
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="收起监控"
          onClick={() => setPanelOpen(false)}
        >
          <X className="size-4" />
        </Button>
      </header>
      <ScrollArea className="min-h-0 flex-1">
        <div className="p-3">
          <ActiveTaskList />
        </div>
      </ScrollArea>
    </section>
  )
}
