/**
 * 仪表盘用到的黑盒组件：助理协作画布、本周学习、助理状态、智能体运行统计。概况已改为基础组件绑定 /source/myStats。
 * 均为黑盒组件（自取数据），由仪表盘文档的组件树摆放；属性只控制展示，如助理状态列出的任务数。
 * 文档统计按本地数据计算；学习数据与运行统计当前为示例并明确标注。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { NeonChip } from "@/components/studio"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { AssistantTabCanvas } from "@/features/studio/home/canvas/AssistantTabCanvas"
import type { CanvasFrame } from "@/features/studio/home/canvas/types"
import { canvasFitPadding, canvasVisibleArea } from "@/features/studio/home/cockpit-dimensions"
import { HomeAgentRunStats } from "@/features/studio/home/HomeAgentRunStats"
import { HomeWidgetCard } from "@/features/studio/home/HomeWidgetCard"
import { useActiveTasks } from "@/lib/api/rest/ai/task"
import { useSdocMyStats } from "../data/queries"
import { ActiveTaskList } from "../monitor/ActiveTaskList"
import { numberProp, type WidgetComponentProps } from "../runtime/widget-registry"

/** 左右两侧都有浮层、上下无遮挡 */
const FRAME_INSETS = { top: 0, bottom: 0, left: true, right: true }
const FRAME: CanvasFrame = {
  fitPadding: canvasFitPadding(FRAME_INSETS),
  area: canvasVisibleArea(FRAME_INSETS),
  wheelZoom: true
}

function StatRow({ label, value, unit }: { label: string; value: number; unit: string }) {
  return (
    <li className="flex items-baseline justify-between gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">
        {value}
        <span className="ml-1 font-normal text-muted-foreground text-xs">{unit}</span>
      </span>
    </li>
  )
}

/** aaf.assistant-canvas：助理协作画布，实时任务数，可下钻运行实况 */
export function AssistantCanvasWidget() {
  return <AssistantTabCanvas frame={FRAME} />
}

/** sdoc.learning-week：本周学习时长、连续天数、待复习与复习完成率 */
export function LearningWeekWidget() {
  const { data: stats, isLoading } = useSdocMyStats()
  if (isLoading || !stats) return <Skeleton className="h-40 w-full rounded-xl" />
  const { learning } = stats
  return (
    <HomeWidgetCard
      title="本周学习"
      badges={
        learning.sample ? (
          <NeonChip tone="amber" size="sm" className="shrink-0">
            示例
          </NeonChip>
        ) : null
      }
    >
      <ul className="space-y-2">
        <StatRow label="时长" value={learning.weekMinutes} unit="分钟" />
        <StatRow label="连续" value={learning.streakDays} unit="天" />
        <StatRow label="待复习" value={learning.reviewDue} unit="项" />
      </ul>
      <div className="mt-3 space-y-1.5">
        <div className="flex justify-between text-muted-foreground text-xs">
          <span>复习完成率</span>
          <span className="tabular-nums">{Math.round(learning.reviewDoneRate * 100)}%</span>
        </div>
        <Progress value={learning.reviewDoneRate * 100} />
      </div>
    </HomeWidgetCard>
  )
}

/** sdoc.assistant-status：当前用户未终结的任务，随任务事件刷新；属性 limit 为最多列出的任务数 */
export function AssistantStatusWidget({ props }: WidgetComponentProps) {
  const { data: tasks } = useActiveTasks()
  const count = tasks?.length ?? 0
  return (
    <HomeWidgetCard
      title="助理状态"
      badges={
        count > 0 ? (
          <NeonChip tone="emerald" size="sm" dot className="shrink-0">
            工作中
          </NeonChip>
        ) : null
      }
    >
      <ActiveTaskList limit={numberProp(props, "limit", 5)} />
    </HomeWidgetCard>
  )
}

/** aaf.agent-run-stats：智能体运行统计 */
export function AgentRunStatsWidget() {
  return <HomeAgentRunStats />
}
