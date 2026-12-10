"use client"

/**
 * scene_control 指令卡片（AAF-130 #13011；AAF-133 #S5 增 DESCRIBE）。
 *
 * 渲染阶段只展示指令；工具结果到达且 zod 复核通过后，在 useEffect 中按 toolCallId 去重派发到场景 store。
 * 场景未挂载（或不是当前资产）时只显示卡片，不执行；之后挂载也不补执行。
 * DESCRIBE 为只读动作（读取资产清单摘要供助理使用），结果不含 clientCommand，卡片只显示读取状态，不派发。
 *
 * @author AaronZZH & Kiro
 */

import { Box } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { parseSceneCommand, type SceneAction, type SceneCommand } from "./scene-command"
import { useSceneStore } from "./scene-store"

const ACTION_LABELS: Record<SceneAction, string> = {
  PLAY_ANIMATION: "播放动画",
  SET_EXPRESSION: "切换表情",
  HIGHLIGHT: "高亮部件",
  FOCUS: "聚焦部件",
  SET_VISIBLE: "显示/隐藏部件",
  SET_MATERIAL: "更换材质",
  RESET: "重置场景"
}

/** 只读动作：读取当前资产的部件、动画、表情、材质摘要。 */
const DESCRIBE_ACTION = "DESCRIBE"

export interface SceneControlCardProps {
  toolCallId: string
  /** 工具调用参数，用于识别只读的 DESCRIBE */
  args?: unknown
  result?: unknown
  isError?: boolean
}

/** 从工具调用参数读取 action；参数缺失或结构不符时返回 null。 */
function readAction(args: unknown): string | null {
  if (typeof args !== "object" || args === null || !("action" in args)) return null
  const action = (args as { action: unknown }).action
  return typeof action === "string" ? action : null
}

/**
 * 结果是否为只读查询：执行成功且不带 clientCommand。
 * 助理事件流不下发工具参数，只能据结果识别 DESCRIBE；带 clientCommand 或失败的结果仍走指令卡片。
 */
function isReadOnlyResult(result: unknown): boolean {
  let value: unknown = result
  if (typeof result === "string") {
    try {
      value = JSON.parse(result)
    } catch {
      return false
    }
  }
  if (typeof value !== "object" || value === null) return false
  const record = value as { resultState?: unknown; clientCommand?: unknown }
  return record.resultState === "SUCCESS" && record.clientCommand === undefined
}

/** 指令的参数摘要，用于卡片副标题。 */
function describeCommand(command: SceneCommand): string {
  switch (command.action) {
    case "PLAY_ANIMATION":
      return command.animation
    case "SET_EXPRESSION":
      return command.expression
    case "HIGHLIGHT":
    case "FOCUS":
      return command.targets.join("、")
    case "SET_VISIBLE":
      return `${command.visible ? "显示" : "隐藏"}：${command.targets.join("、")}`
    case "SET_MATERIAL":
      return `${command.material} → ${command.targets.join("、")}`
    case "RESET":
      return "恢复初始状态"
  }
}

/** 工具报错时的结果文本（截断），用于说明指令为何未执行。 */
function describeResult(result: unknown): string {
  const text = typeof result === "string" ? result : JSON.stringify(result)
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
}

function CardShell({
  title,
  subtitle,
  failureReason,
  status
}: {
  title: string
  subtitle: string | null
  failureReason: string | null
  status: { label: string; variant: "default" | "secondary" | "outline" | "destructive" }
}) {
  return (
    <div
      className="my-2 flex items-center gap-3 rounded-lg border bg-muted/40 px-3 py-2 text-sm"
      data-testid="scene-control-card"
    >
      <Box className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {subtitle ? <p className="truncate text-muted-foreground text-xs">{subtitle}</p> : null}
        {failureReason ? (
          <p className="line-clamp-2 text-destructive text-xs" title={failureReason}>
            {failureReason}
          </p>
        ) : null}
      </div>
      <Badge variant={status.variant}>{status.label}</Badge>
    </div>
  )
}

/** DESCRIBE 卡片：只读，不派发到场景 store。 */
function DescribeCard({ result, isError }: { result?: unknown; isError?: boolean }) {
  const hasResult = result !== undefined
  const status = !hasResult
    ? { label: "读取中", variant: "secondary" as const }
    : isError
      ? { label: "读取失败", variant: "destructive" as const }
      : { label: "已读取", variant: "secondary" as const }
  return (
    <CardShell
      title="读取场景信息"
      subtitle="只读取部件、动画、表情与材质，不改变画面"
      failureReason={hasResult && isError ? describeResult(result) : null}
      status={status}
    />
  )
}

function CommandCard({ toolCallId, result, isError }: SceneControlCardProps) {
  const hasResult = result !== undefined
  const command = useMemo(
    () => (hasResult && !isError ? parseSceneCommand(result) : null),
    [hasResult, isError, result]
  )
  const executed = useSceneStore((s) => s.executedToolCallIds.includes(toolCallId))
  const [skipped, setSkipped] = useState(false)

  useEffect(() => {
    if (!command) return
    const outcome = useSceneStore.getState().applyCommand(toolCallId, command)
    if (outcome === "not-mounted") setSkipped(true)
  }, [toolCallId, command])

  const status = !hasResult
    ? { label: "等待结果", variant: "secondary" as const }
    : !command
      ? { label: "指令未执行", variant: "destructive" as const }
      : executed
        ? { label: "已执行", variant: "default" as const }
        : skipped
          ? { label: "场景未加载", variant: "outline" as const }
          : { label: "执行中", variant: "secondary" as const }
  // 未执行时展示原因：工具报错显示错误信息，否则为结果格式无法识别
  const failureReason =
    hasResult && !command ? (isError ? describeResult(result) : "工具结果格式无法识别") : null

  return (
    <CardShell
      title={command ? ACTION_LABELS[command.action] : "3D 场景控制"}
      subtitle={command ? describeCommand(command) : null}
      failureReason={failureReason}
      status={status}
    />
  )
}

export function SceneControlCard({ toolCallId, args, result, isError }: SceneControlCardProps) {
  if (readAction(args) === DESCRIBE_ACTION || (!isError && isReadOnlyResult(result))) {
    return <DescribeCard result={result} isError={isError} />
  }
  return <CommandCard toolCallId={toolCallId} result={result} isError={isError} />
}
