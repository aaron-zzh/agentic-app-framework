/**
 * 任务看板：桌面按状态分列，手机上改成顶部页签，分组相同
 * @author AaronZZH & Kiro
 */

"use client"

import { useMemo } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { DevTask } from "@/lib/api/rest/auto-dev/types"
import { BOARD_COLUMNS, unmetDependencies } from "../status"
import { TaskCard } from "./TaskCard"

interface TaskBoardProps {
  tasks: DevTask[]
}

function ColumnBody({ tasks, all }: { tasks: DevTask[]; all: DevTask[] }) {
  if (tasks.length === 0) {
    return <p className="py-6 text-center text-muted-foreground text-xs">暂无任务</p>
  }
  return (
    <div className="space-y-2">
      {tasks.map((task) => (
        <TaskCard key={task.id} task={task} blockedBy={unmetDependencies(task, all)} />
      ))}
    </div>
  )
}

export function TaskBoard({ tasks }: TaskBoardProps) {
  const columns = useMemo(
    () =>
      BOARD_COLUMNS.map((column) => ({
        ...column,
        tasks: tasks.filter((task) => column.statuses.includes(task.status))
      })),
    [tasks]
  )
  // 有任务正在运行或等授权时默认落在“进行中”，否则落在第一个有任务的分组
  const defaultColumn =
    columns.find((column) => column.id === "running" && column.tasks.length > 0)?.id ??
    columns.find((column) => column.tasks.length > 0)?.id ??
    columns[0].id

  return (
    <div className="@container">
      <div className="@3xl:hidden">
        <Tabs defaultValue={defaultColumn}>
          <TabsList className="w-full justify-start overflow-x-auto">
            {columns.map((column) => (
              <TabsTrigger key={column.id} value={column.id} className="shrink-0">
                {column.label} {column.tasks.length}
              </TabsTrigger>
            ))}
          </TabsList>
          {columns.map((column) => (
            <TabsContent key={column.id} value={column.id}>
              <ColumnBody tasks={column.tasks} all={tasks} />
            </TabsContent>
          ))}
        </Tabs>
      </div>
      <div className="@3xl:grid hidden @3xl:grid-cols-5 @3xl:gap-3">
        {columns.map((column) => (
          <section key={column.id} className="space-y-2">
            <h3 className="font-medium text-muted-foreground text-sm">
              {column.label} · {column.tasks.length}
            </h3>
            <ColumnBody tasks={column.tasks} all={tasks} />
          </section>
        ))}
      </div>
    </div>
  )
}
