/**
 * 数字座舱「仪表盘」应用：布局同 Studio 首页座舱大屏。中央为助理协作画布（实时任务数，可下钻运行实况），
 * 左栏为文档与学习统计，右栏为助理实时状态与智能体运行统计。
 * 文档统计按本地数据计算；学习数据与运行统计当前为示例并明确标注。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { NeonChip } from "@/components/studio"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { useSdocMyStats } from "@/features/sdoc/data/queries"
import { ActiveTaskList } from "@/features/sdoc/monitor/ActiveTaskList"
import { AssistantTabCanvas } from "@/features/studio/home/canvas/AssistantTabCanvas"
import type { CanvasFrame } from "@/features/studio/home/canvas/types"
import {
  canvasFitPadding,
  canvasVisibleArea,
  HOME_LEFT_PANEL_WIDTH,
  HOME_PANEL_GAP,
  HOME_RIGHT_PANEL_WIDTH
} from "@/features/studio/home/cockpit-dimensions"
import { HomeAgentRunStats } from "@/features/studio/home/HomeAgentRunStats"
import { HomeWidgetCard } from "@/features/studio/home/HomeWidgetCard"
import { useActiveTasks } from "@/lib/api/rest/ai/task"

/** 左右两侧都有浮层、上下无遮挡 */
const FRAME_INSETS = { top: 0, bottom: 0, left: true, right: true }
const FRAME: CanvasFrame = {
  fitPadding: canvasFitPadding(FRAME_INSETS),
  area: canvasVisibleArea(FRAME_INSETS),
  wheelZoom: true
}

/** 右栏底部为外壳的助理浮动按钮（48px）让出的高度 */
const ASSISTANT_BUTTON_CLEARANCE = 48 + HOME_PANEL_GAP

/** 助理状态里最多列出的任务数 */
const MAX_TASKS = 5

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

function StatsPanels() {
  const { data: stats, isLoading } = useSdocMyStats()
  if (isLoading || !stats) return <Skeleton className="h-48 w-full rounded-xl" />
  const { learning } = stats
  return (
    <>
      <HomeWidgetCard title="概况">
        <ul className="space-y-2">
          <StatRow label="文档" value={stats.docCount} unit="份" />
          <StatRow label="空间" value={stats.spaceCount} unit="个" />
          <StatRow label="知识点" value={stats.knowledgeCount} unit="个" />
          <StatRow label="收藏" value={stats.favoriteCount} unit="份" />
          <StatRow label="待整理" value={stats.inboxCount} unit="条" />
        </ul>
      </HomeWidgetCard>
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
    </>
  )
}

/** 助理实时状态：当前用户未终结的任务，随任务事件刷新 */
function AssistantStatusPanel() {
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
      <ActiveTaskList limit={MAX_TASKS} />
    </HomeWidgetCard>
  )
}

export function DashboardView() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_50%_45%,rgba(79,70,229,0.22),rgba(2,6,23,0.96)_65%)]">
      {/* 四周暗角，画在画布之下 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 shadow-[inset_0_0_160px_40px_rgba(2,6,23,0.85)]"
      />
      <div className="absolute inset-0">
        <AssistantTabCanvas frame={FRAME} />
      </div>

      <aside
        aria-label="统计"
        className="absolute z-20 flex flex-col gap-3 overflow-y-auto"
        style={{
          top: HOME_PANEL_GAP,
          bottom: HOME_PANEL_GAP,
          left: HOME_PANEL_GAP,
          width: HOME_LEFT_PANEL_WIDTH
        }}
      >
        <StatsPanels />
      </aside>

      <aside
        aria-label="助理"
        className="absolute z-20 flex flex-col gap-3 overflow-y-auto"
        style={{
          top: HOME_PANEL_GAP,
          bottom: HOME_PANEL_GAP + ASSISTANT_BUTTON_CLEARANCE,
          right: HOME_PANEL_GAP,
          width: HOME_RIGHT_PANEL_WIDTH
        }}
      >
        <AssistantStatusPanel />
        <HomeAgentRunStats />
      </aside>
    </div>
  )
}
