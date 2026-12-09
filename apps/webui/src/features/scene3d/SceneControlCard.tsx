"use client"

/**
 * scene_control 指令卡片（AAF-130 #13011）。
 *
 * 渲染阶段只展示指令；工具结果到达且 zod 复核通过后，在 useEffect 中按 toolCallId 去重派发到场景 store。
 * 场景未挂载（或不是当前场景）时只显示卡片，不执行；之后挂载也不补执行。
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

export interface SceneControlCardProps {
  toolCallId: string
  result?: unknown
  isError?: boolean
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

export function SceneControlCard({ toolCallId, result, isError }: SceneControlCardProps) {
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
    if (outcome === "not-mounted") {
      setSkipped(true)
      console.warn("[scene_control] 场景未加载，指令未执行", {
        toolCallId,
        commandSceneId: command.sceneId,
        mountedSceneId: useSceneStore.getState().mountedSceneId
      })
    }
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

  useEffect(() => {
    if (hasResult && !command) {
      console.warn("[scene_control] 指令未执行", { toolCallId, isError, result })
    }
  }, [hasResult, command, toolCallId, isError, result])

  return (
    <div
      className="my-2 flex items-center gap-3 rounded-lg border bg-muted/40 px-3 py-2 text-sm"
      data-testid="scene-control-card"
    >
      <Box className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{command ? ACTION_LABELS[command.action] : "3D 场景控制"}</p>
        {command ? (
          <p className="truncate text-muted-foreground text-xs">{describeCommand(command)}</p>
        ) : null}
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
