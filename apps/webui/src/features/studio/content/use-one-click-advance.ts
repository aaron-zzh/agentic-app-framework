/**
 * 一键生成推进驱动：会话开启时在项目空闲（无当前 Task、范围内无活动 Run）且稳定 1 秒后，
 * 强制拉取最新图谱、就绪度与进度再判定一次，按依赖提议并启动下一批。
 *
 * <p>Task 终结经 `task.status.changed` 失效 progress；采用等对象变化经 AIGC 事件失效图谱与就绪度，
 * 本 hook 随查询结果变化重新判定，不需要页面传入回调。409 不重试同一提议，冷却后等下次空闲重新计算；
 * 其他错误关闭会话并回调 onStartFailed（页面打开生成提议面板并预置同一批）。
 *
 * @example
 * const oneClick = useOneClickAdvance({ projectId, objects: graph?.objects, readiness, progress,
 *   enabled: canEditProject, onStartFailed: (preset) => openProposalPanel(preset) })
 * oneClick.start()
 * @author AaronZZH & Kiro
 */

"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  type AigcObjectReadiness,
  type AigcProjectObject,
  type AigcProjectProgress,
  aigcProjectApi,
  aigcProjectKeys
} from "@/lib/api/rest/ai/aigc"
import { notify } from "@/lib/notification"
import { useEventSubscription } from "@/lib/realtime/use-event-subscription"
import type { OneClickProposalPreset } from "./object-default-instruction"
import {
  type OneClickAdvance,
  type OneClickBatch,
  oneClickAttemptKey,
  resolveOneClickAdvance,
  shouldKeepSessionOpen
} from "./one-click-advance"
import { ONE_CLICK_DONE_MESSAGE, oneClickBatchMessage } from "./one-click-copy"
import { getOneClickSessionStore, useOneClickSession } from "./one-click-session-store"
import { useOneClickGeneration } from "./use-one-click-generation"

/** 空闲条件需要稳定的时长（毫秒），吸收 Run 终结与候选登记之间的短暂窗口。 */
export const ONE_CLICK_IDLE_STABLE_MS = 1000
/** 409 或拉取失败后的冷却时长（毫秒），之后等下次空闲重新计算。 */
export const ONE_CLICK_COOLDOWN_MS = 10_000

const TASK_STATUS_EVENT_TYPE = "task.status.changed"

export type OneClickAdvancePhase = "idle" | "proposing" | "waiting" | "failed"

function optionalObjectIds(objects: AigcProjectObject[]): number[] {
  return objects.filter((object) => object.contractRole === "OPTIONAL").map((object) => object.id)
}

export function useOneClickAdvance(input: {
  projectId: number
  objects: AigcProjectObject[] | undefined
  readiness: AigcObjectReadiness[] | undefined
  progress: AigcProjectProgress | undefined
  /** 项目可编辑（项目更新权限 + 生命周期可写） */
  enabled: boolean
  /** 提议或批准返回非 409 错误时回调，入参为同一批的预置草稿 */
  onStartFailed?: (preset: OneClickProposalPreset, message: string) => void
}): {
  advance: OneClickAdvance | null
  active: boolean
  phase: OneClickAdvancePhase
  error: string | null
  /** 正在提议的本批对象 */
  proposingObjectIds: number[]
  /** 本次会话因全部完成而关闭 */
  finished: boolean
  start: () => void
  stop: () => void
  retry: (objectIds: number[]) => void
  dismiss: () => void
} {
  const { projectId, objects, readiness, progress, enabled } = input
  const queryClient = useQueryClient()
  const runGeneration = useOneClickGeneration(projectId)
  const active = useOneClickSession(projectId, (state) => state.active)
  const attemptedKeys = useOneClickSession(projectId, (state) => state.attemptedKeys)
  const [proposingObjectIds, setProposingObjectIds] = useState<number[]>([])
  const [error, setError] = useState<string | null>(null)
  const [finished, setFinished] = useState(false)
  const [tick, setTick] = useState(0)
  const busyRef = useRef(false)
  const cooldownUntilRef = useRef(0)
  const disposedRef = useRef(false)
  const onStartFailedRef = useRef(input.onStartFailed)
  onStartFailedRef.current = input.onStartFailed

  useEffect(() => {
    disposedRef.current = false
    return () => {
      disposedRef.current = true
    }
  }, [])

  // Task 状态事件不带 projectId：按当前 Task 匹配后失效项目 progress
  const currentTaskId = progress?.currentTask?.taskId ?? null
  useEventSubscription(TASK_STATUS_EVENT_TYPE, (event) => {
    if (event.type !== TASK_STATUS_EVENT_TYPE || currentTaskId === null) return
    if (event.payload.taskId !== currentTaskId) return
    void queryClient.invalidateQueries({ queryKey: aigcProjectKeys.progress(projectId) })
  })

  const attemptedSet = useMemo(() => new Set(attemptedKeys), [attemptedKeys])
  const advance = useMemo(
    () =>
      objects && readiness && progress
        ? resolveOneClickAdvance({
            objects,
            readiness,
            hasCurrentTask: progress.currentTask != null,
            attemptedKeys: attemptedSet
          })
        : null,
    [attemptedSet, objects, progress, readiness]
  )
  const advanceSignature = advance ? JSON.stringify(advance) : "none"

  const scheduleRetryAfterCooldown = useCallback(() => {
    cooldownUntilRef.current = Date.now() + ONE_CLICK_COOLDOWN_MS
    setTimeout(() => {
      if (!disposedRef.current) setTick((value) => value + 1)
    }, ONE_CLICK_COOLDOWN_MS)
  }, [])

  /** 提议并启动一批；成功后记录尝试键，409 冷却等待，其他错误关闭会话。 */
  const runBatch = useCallback(
    async (batch: OneClickBatch, freshReadiness: AigcObjectReadiness[]) => {
      const session = getOneClickSessionStore(projectId).getState()
      const readinessById = new Map(freshReadiness.map((item) => [item.projectObjectId, item]))
      const preset: OneClickProposalPreset = { key: batch.key, items: batch.items }
      setProposingObjectIds(batch.objectIds)
      setError(null)
      const result = await runGeneration(preset)
      if (disposedRef.current) return
      setProposingObjectIds([])
      if (result.ok) {
        session.recordAttempts(
          batch.objectIds.map((id) => oneClickAttemptKey(id, readinessById.get(id)))
        )
        notify.success(oneClickBatchMessage(batch.objectIds, objects ?? []))
        return
      }
      if (result.conflict) {
        scheduleRetryAfterCooldown()
        return
      }
      session.stop()
      setError(result.message)
      onStartFailedRef.current?.(preset, result.message)
    },
    [objects, projectId, runGeneration, scheduleRetryAfterCooldown]
  )

  /** 以最新权威数据再判定一次，再决定开始、停止或继续等待。 */
  const decide = useCallback(async () => {
    if (busyRef.current) return
    busyRef.current = true
    try {
      const [graph, freshProgress] = await Promise.all([
        queryClient.fetchQuery({
          queryKey: aigcProjectKeys.graph(projectId),
          queryFn: () => aigcProjectApi.graph(projectId),
          staleTime: 0
        }),
        queryClient.fetchQuery({
          queryKey: aigcProjectKeys.progress(projectId),
          queryFn: () => aigcProjectApi.progress(projectId),
          staleTime: 0
        })
      ])
      const optionalIds = optionalObjectIds(graph.objects)
      const freshReadiness = await queryClient.fetchQuery({
        queryKey: aigcProjectKeys.readiness(projectId, optionalIds),
        queryFn: () => aigcProjectApi.readiness(projectId, optionalIds),
        staleTime: 0
      })
      const session = getOneClickSessionStore(projectId).getState()
      if (disposedRef.current || !session.active) return
      const fresh = resolveOneClickAdvance({
        objects: graph.objects,
        readiness: freshReadiness,
        hasCurrentTask: freshProgress.currentTask != null,
        attemptedKeys: new Set(session.attemptedKeys)
      })
      switch (fresh.kind) {
        case "busy":
          return
        case "done":
          session.stop()
          session.clearAttempts(session.attemptedKeys)
          setFinished(true)
          notify.success(ONE_CLICK_DONE_MESSAGE)
          return
        case "stopped":
          if (!shouldKeepSessionOpen(fresh.reasons)) session.stop()
          return
        case "start":
          await runBatch(fresh.batch, freshReadiness)
          return
      }
    } catch {
      // 拉取失败视为暂时性问题：冷却后等下次空闲重新判定，不关闭会话
      if (!disposedRef.current) scheduleRetryAfterCooldown()
    } finally {
      busyRef.current = false
    }
  }, [projectId, queryClient, runBatch, scheduleRetryAfterCooldown])

  // 会话开启且看起来空闲时，稳定 1 秒（冷却期内延后）再判定；数据变化会重置计时
  // biome-ignore lint/correctness/useExhaustiveDependencies: 以判定结果签名与冷却 tick 作为变化信号，decide 读取当期数据
  useEffect(() => {
    if (!active || !enabled || advance === null || advance.kind === "busy") return
    const wait = Math.max(ONE_CLICK_IDLE_STABLE_MS, cooldownUntilRef.current - Date.now())
    const timer = setTimeout(() => void decide(), wait)
    return () => clearTimeout(timer)
  }, [active, enabled, advanceSignature, tick])

  const start = useCallback(() => {
    const session = getOneClickSessionStore(projectId).getState()
    session.clearAttempts(session.attemptedKeys)
    cooldownUntilRef.current = 0
    setError(null)
    setFinished(false)
    session.start()
  }, [projectId])

  const stop = useCallback(() => {
    const session = getOneClickSessionStore(projectId).getState()
    session.stop()
    session.clearAttempts(session.attemptedKeys)
    setError(null)
  }, [projectId])

  const retry = useCallback(
    (objectIds: number[]) => {
      const session = getOneClickSessionStore(projectId).getState()
      const prefixes = objectIds.map((id) => `${id}:`)
      session.clearAttempts(
        session.attemptedKeys.filter((key) => prefixes.some((prefix) => key.startsWith(prefix)))
      )
      cooldownUntilRef.current = 0
      setError(null)
      setFinished(false)
      session.start()
    },
    [projectId]
  )

  const dismiss = useCallback(() => {
    setFinished(false)
    setError(null)
  }, [])

  const phase: OneClickAdvancePhase =
    proposingObjectIds.length > 0
      ? "proposing"
      : error !== null
        ? "failed"
        : active && advance?.kind === "busy"
          ? "waiting"
          : "idle"

  return {
    advance,
    active,
    phase,
    error,
    proposingObjectIds,
    finished,
    start,
    stop,
    retry,
    dismiss
  }
}
