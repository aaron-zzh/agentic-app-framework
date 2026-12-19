/**
 * 任务信息：说明、完成标准、写入范围、依赖、结果与失败原因
 * @author AaronZZH & Kiro
 */

import { Badge } from "@/components/ui/badge"
import type { DevTask } from "@/lib/api/rest/auto-dev/types"
import { KIND_LABEL } from "../status"
import { TaskStatusBadge } from "./TaskStatusBadge"

interface TaskInfoPanelProps {
  task: DevTask
  /** 同项目的全部任务，用来把依赖 ID 显示成序号 */
  siblings: DevTask[]
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-muted-foreground text-xs">{label}</p>
      {children}
    </div>
  )
}

export function TaskInfoPanel({ task, siblings }: TaskInfoPanelProps) {
  const dependencies = task.dependsOn.map((id) => siblings.find((item) => item.id === id))
  const failed = task.status === "FAILED" || task.status === "INTERRUPTED"
  return (
    <div className="space-y-4 rounded-xl border bg-card px-4 py-4 text-sm">
      <div className="space-y-2">
        <p className="text-muted-foreground text-xs">#{task.seq}</p>
        <h2 className="break-words font-semibold text-lg">{task.title}</h2>
        <div className="flex flex-wrap items-center gap-1.5">
          <TaskStatusBadge status={task.status} />
          <Badge variant="secondary">{KIND_LABEL[task.kind]}</Badge>
        </div>
      </div>
      {task.statusReason && (failed || task.status === "CANCELLED") ? (
        <p className="break-words rounded-lg bg-red-500/10 px-3 py-2 text-red-600 dark:text-red-400">
          {task.statusReason}
        </p>
      ) : null}
      {task.description ? (
        <Field label="说明">
          <p className="whitespace-pre-wrap break-words">{task.description}</p>
        </Field>
      ) : null}
      {task.acceptance ? (
        <Field label="完成标准">
          <p className="whitespace-pre-wrap break-words">{task.acceptance}</p>
        </Field>
      ) : null}
      {task.writeScope.length > 0 ? (
        <Field label="写入范围">
          <ul className="space-y-0.5">
            {task.writeScope.map((pattern) => (
              <li key={pattern}>
                <code className="break-all text-xs">{pattern}</code>
              </li>
            ))}
          </ul>
        </Field>
      ) : null}
      {dependencies.length > 0 ? (
        <Field label="依赖">
          <div className="flex flex-wrap gap-1.5">
            {dependencies.map((dependency, index) => (
              <Badge key={task.dependsOn[index]} variant="outline">
                {dependency
                  ? `#${dependency.seq} ${dependency.title}`
                  : `#${task.dependsOn[index]}`}
              </Badge>
            ))}
          </div>
        </Field>
      ) : null}
      {task.resultSummary ? (
        <Field label="结果摘要">
          <p className="whitespace-pre-wrap break-words">{task.resultSummary}</p>
        </Field>
      ) : null}
      {task.branch ? (
        <Field label="分支">
          <code className="break-all text-xs">{task.branch}</code>
        </Field>
      ) : null}
    </div>
  )
}
