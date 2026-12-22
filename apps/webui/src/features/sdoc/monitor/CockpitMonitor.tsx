/**
 * 监控模块：挂在底栏，标题栏为页签与焦点画板的文档名称，标题栏的关闭按钮收起底栏。
 * 页签（AAF-144 #14418、AAF-145 #14503，从左到右；12-20 修订）：
 * - 剪辑：焦点画板正在编辑演示且分页视图合法时才有（CutTab：时间线）；不显示计数；
 * - 审核：焦点画板正在编辑演示时才有（ReviewTab：工具栏 + 页卡条）；页签后附有风险且未通过的页数；
 * - 协作：浏览模式且有焦点文档时才有（CollabPanel：成员、可见性、分享，12-20 修订三）；不作默认页签；
 * - 任务：助理进行中的任务及状态（随任务事件刷新），页签后附进行中任务数。
 * 浏览模式为「协作」「任务」（多页预览在画板上，不在监控区）；切到编辑模式后为「剪辑」「审核」「任务」。
 * 用户选过的页签按文档 uid 记入编辑会话，切换焦点画板再切回保持；不持久化（默认页签规则见 editing/use-monitor-tab.ts）。
 * 页签内容常驻挂载（keepMounted），各页签只在自己为当前页签时做会改选中对象的副作用（见 ReviewTab 的 active）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { FileText, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ActiveTaskList } from "@/features/sdoc/monitor/ActiveTaskList"
import { useActiveTasks } from "@/lib/api/rest/ai/task"
import { CutTab } from "../editing/CutTab"
import { type MonitorTab, useEditingSessionStore } from "../editing/editing-session-store"
import { useFocusedCut } from "../editing/use-focused-cut"
import { useMonitorTab } from "../editing/use-monitor-tab"
import { ReviewTab } from "../review/ReviewTab"
import { reviewProgress } from "../review/review-rows"
import { useFocusedReview } from "../review/use-review-rows"
import { useCockpitStore } from "../shell/store"
import { useFocusedDoc } from "../workspace/use-focused-doc"
import { CollabPanel } from "./CollabPanel"

function isMonitorTab(value: unknown): value is MonitorTab {
  return value === "cut" || value === "review" || value === "collab" || value === "tasks"
}

export function CockpitMonitor() {
  const setPanelOpen = useCockpitStore((s) => s.setPanelOpen)
  const review = useFocusedReview()
  const cut = useFocusedCut(review)
  const { doc } = useFocusedDoc()
  const setMonitorTab = useEditingSessionStore((s) => s.setMonitorTab)
  const { data: tasks } = useActiveTasks()
  const { tab, tabs, uid } = useMonitorTab(review, cut, doc?.uid ?? null)
  const pendingRisky = review ? reviewProgress(review.rows).pendingRisky : 0
  const taskCount = tasks?.length ?? 0

  return (
    <section aria-label="监控" className="flex h-full min-h-0 flex-col">
      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (uid && isMonitorTab(value)) setMonitorTab(uid, value)
        }}
        className="min-h-0 flex-1 gap-0"
      >
        <header className="flex h-9 shrink-0 items-center justify-between border-b px-3">
          <div className="flex min-w-0 items-center gap-3">
            <TabsList variant="line" aria-label="监控">
              {tabs.includes("cut") && <TabsTrigger value="cut">剪辑</TabsTrigger>}
              {tabs.includes("review") && (
                <TabsTrigger
                  value="review"
                  aria-label={pendingRisky > 0 ? `审核，${pendingRisky} 页待处理` : "审核"}
                >
                  审核
                  {pendingRisky > 0 && (
                    <Badge variant="secondary" className="h-4 px-1.5 tabular-nums">
                      {pendingRisky}
                    </Badge>
                  )}
                </TabsTrigger>
              )}
              {tabs.includes("collab") && <TabsTrigger value="collab">协作</TabsTrigger>}
              <TabsTrigger
                value="tasks"
                aria-label={taskCount > 0 ? `任务，${taskCount} 项进行中` : "任务"}
              >
                任务
                {taskCount > 0 && (
                  <Badge variant="secondary" className="h-4 px-1.5 tabular-nums">
                    {taskCount}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>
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
        {cut && tabs.includes("cut") && (
          <TabsContent value="cut" className="min-h-0 overflow-y-auto">
            <CutTab cut={cut} />
          </TabsContent>
        )}
        {review && tabs.includes("review") && (
          <TabsContent value="review" className="min-h-0 overflow-y-auto">
            <ReviewTab data={review} active={tab === "review"} />
          </TabsContent>
        )}
        {doc && tabs.includes("collab") && (
          <TabsContent value="collab" className="min-h-0 overflow-y-auto">
            <CollabPanel doc={doc} />
          </TabsContent>
        )}
        <TabsContent value="tasks" className="min-h-0">
          <ScrollArea className="h-full">
            <div className="p-3">
              <ActiveTaskList />
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </section>
  )
}
