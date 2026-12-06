/**
 * 一键生成推进状态横幅：显示本批进行中、等待空闲、停止原因（附入口）、失败与全部完成。
 *
 * <p>只渲染驱动 hook 的结果，不持有业务状态。
 * @author AaronZZH & Kiro
 */

"use client"

import { CircleAlert, CircleCheckBig, LoaderCircle, PauseCircle } from "lucide-react"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { AigcProjectObject } from "@/lib/api/rest/ai/aigc"
import type { OneClickAdvance } from "./one-click-advance"
import {
  ONE_CLICK_DONE_MESSAGE,
  type OneClickStopLine,
  oneClickProposingTitle,
  oneClickStopLines
} from "./one-click-copy"
import type { OneClickAdvancePhase } from "./use-one-click-advance"

export interface OneClickAdvanceStatusProps {
  advance: OneClickAdvance | null
  active: boolean
  phase: OneClickAdvancePhase
  error: string | null
  proposingObjectIds: number[]
  finished: boolean
  objects: AigcProjectObject[]
  onOpenObject: (objectId: number) => void
  onOpenBrief: () => void
  onRetry: (objectIds: number[]) => void
  onStop: () => void
  onGoDelivery: () => void
  onDismiss: () => void
}

function StopLineAction({
  line,
  onOpenObject,
  onOpenBrief,
  onRetry
}: {
  line: OneClickStopLine
  onOpenObject: (objectId: number) => void
  onOpenBrief: () => void
  onRetry: (objectIds: number[]) => void
}) {
  const firstId = line.objectIds.at(0)
  switch (line.kind) {
    case "awaitingAdoption":
      return firstId === undefined ? null : (
        <Button type="button" variant="outline" size="xs" onClick={() => onOpenObject(firstId)}>
          去确认
        </Button>
      )
    case "needsInput":
      return firstId === undefined ? null : (
        <Button type="button" variant="outline" size="xs" onClick={() => onOpenObject(firstId)}>
          去提供
        </Button>
      )
    case "needsContext":
      return (
        <Button type="button" variant="outline" size="xs" onClick={onOpenBrief}>
          打开项目简报
        </Button>
      )
    case "failed":
      return (
        <Button type="button" variant="outline" size="xs" onClick={() => onRetry(line.objectIds)}>
          重试
        </Button>
      )
  }
}

export function OneClickAdvanceStatus({
  advance,
  active,
  phase,
  error,
  proposingObjectIds,
  finished,
  objects,
  onOpenObject,
  onOpenBrief,
  onRetry,
  onStop,
  onGoDelivery,
  onDismiss
}: OneClickAdvanceStatusProps) {
  if (phase === "proposing") {
    return (
      <Alert role="status" aria-live="polite">
        <LoaderCircle className="animate-spin" />
        <AlertTitle>{oneClickProposingTitle(proposingObjectIds, objects)}</AlertTitle>
        <AlertDescription>正在创建生成提议并确认启动。</AlertDescription>
      </Alert>
    )
  }
  if (phase === "failed") {
    return (
      <Alert variant="destructive" role="alert">
        <CircleAlert />
        <AlertTitle>未能自动开始生成</AlertTitle>
        <AlertDescription>
          {error ?? "请稍后重试"}。已打开生成提议面板，可检查后手动启动。
        </AlertDescription>
        <AlertAction>
          <Button type="button" variant="ghost" size="xs" onClick={onDismiss}>
            知道了
          </Button>
        </AlertAction>
      </Alert>
    )
  }
  if (finished) {
    return (
      <Alert role="status" aria-live="polite">
        <CircleCheckBig />
        <AlertTitle>{ONE_CLICK_DONE_MESSAGE}</AlertTitle>
        <AlertDescription>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="xs" onClick={onGoDelivery}>
              前往完成交付
            </Button>
            <Button type="button" variant="ghost" size="xs" onClick={onDismiss}>
              关闭
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    )
  }
  if (active && (advance === null || advance.kind === "busy" || advance.kind === "start")) {
    return (
      <Alert role="status" aria-live="polite">
        <LoaderCircle className="animate-spin" />
        <AlertTitle>一键生成进行中</AlertTitle>
        <AlertDescription>当前内容生成并采用后，将按依赖自动生成下一批。</AlertDescription>
        <AlertAction>
          <Button type="button" variant="ghost" size="xs" onClick={onStop}>
            停止
          </Button>
        </AlertAction>
      </Alert>
    )
  }
  if (advance?.kind !== "stopped") return null
  const lines = oneClickStopLines(advance.reasons, objects)
  // 会话已关闭时只保留失败重试入口；其余原因在会话开启时提示
  const visibleLines = active ? lines : lines.filter((line) => line.kind === "failed")
  if (visibleLines.length === 0) {
    return active ? (
      <Alert role="status">
        <PauseCircle />
        <AlertTitle>一键生成已暂停</AlertTitle>
        <AlertDescription>暂无可自动推进的内容，可手动处理后继续。</AlertDescription>
        <AlertAction>
          <Button type="button" variant="ghost" size="xs" onClick={onStop}>
            停止
          </Button>
        </AlertAction>
      </Alert>
    ) : null
  }
  return (
    <Alert variant={active ? "default" : "destructive"} role="status" aria-live="polite">
      {active ? <PauseCircle /> : <CircleAlert />}
      <AlertTitle>{active ? "一键生成等待处理" : "一键生成已停止"}</AlertTitle>
      <AlertDescription>
        <ul className="flex flex-col gap-1">
          {visibleLines.map((line) => (
            <li key={line.kind} className="flex flex-wrap items-center gap-2">
              <span>{line.text}</span>
              <StopLineAction
                line={line}
                onOpenObject={onOpenObject}
                onOpenBrief={onOpenBrief}
                onRetry={onRetry}
              />
            </li>
          ))}
        </ul>
      </AlertDescription>
      {active ? (
        <AlertAction>
          <Button type="button" variant="ghost" size="xs" onClick={onStop}>
            停止
          </Button>
        </AlertAction>
      ) : null}
    </Alert>
  )
}
