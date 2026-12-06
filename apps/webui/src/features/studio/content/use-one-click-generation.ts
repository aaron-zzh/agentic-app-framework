/**
 * 一键生成：按预置创建生成提议、全选目标并批准启动，复用项目生成提议的既有 mutation。
 *
 * <p>每一步前读取项目最新版本作为 expectedProjectVersion；开启 retryOnConflict 时，
 * 遇到 409（项目已有未完成的生成任务）每 5 秒重试，最多 6 次。
 *
 * @example
 * const oneClick = useOneClickGeneration(project.id)
 * const result = await oneClick.start(preset, { retryOnConflict: true })
 * if (!result.ok) openProposalPanel(preset)
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  type AigcProjectGenerationProposal,
  useApproveAndStartAigcProjectGeneration,
  useFetchAigcProject,
  useProposeAigcProjectGeneration
} from "@/lib/api/rest/ai/aigc"
import type { OneClickProposalPreset, OneClickProposalStage } from "./object-default-instruction"
import {
  allProposalItemKeys,
  CONFLICT_RETRY_INTERVAL_MS,
  shouldRetryConflict,
  toProposalItemsInput
} from "./one-click-generation"

export type OneClickGenerationPhase = "idle" | "running" | "waiting-conflict" | "started" | "failed"

export interface OneClickGenerationState {
  phase: OneClickGenerationPhase
  stage: OneClickProposalStage | null
  error: string | null
}

export type OneClickGenerationResult =
  | { ok: true; proposal: AigcProjectGenerationProposal }
  | { ok: false; message: string }

const IDLE_STATE: OneClickGenerationState = { phase: "idle", stage: null, error: null }

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function failureMessage(error: unknown): string {
  return error instanceof Error ? error.message : "一键生成失败，请稍后重试"
}

export function useOneClickGeneration(projectId: number) {
  const propose = useProposeAigcProjectGeneration()
  const approveAndStart = useApproveAndStartAigcProjectGeneration()
  const fetchProject = useFetchAigcProject()
  const proposeAsync = propose.mutateAsync
  const approveAsync = approveAndStart.mutateAsync
  const [state, setState] = useState<OneClickGenerationState>(IDLE_STATE)
  const disposedRef = useRef(false)

  useEffect(() => {
    disposedRef.current = false
    return () => {
      disposedRef.current = true
    }
  }, [])

  const start = useCallback(
    async (
      preset: OneClickProposalPreset,
      options: { retryOnConflict?: boolean } = {}
    ): Promise<OneClickGenerationResult> => {
      const stage = preset.stage
      /** 执行一步；允许重试时对 409 等待后重来，组件卸载后不再继续。 */
      async function withConflictRetry<T>(step: () => Promise<T>): Promise<T> {
        let retries = 0
        for (;;) {
          try {
            return await step()
          } catch (error) {
            if (
              options.retryOnConflict !== true ||
              disposedRef.current ||
              !shouldRetryConflict(error, retries)
            ) {
              throw error
            }
            retries += 1
            setState({ phase: "waiting-conflict", stage, error: null })
            await delay(CONFLICT_RETRY_INTERVAL_MS)
            if (disposedRef.current) throw error
            setState({ phase: "running", stage, error: null })
          }
        }
      }

      setState({ phase: "running", stage, error: null })
      try {
        const proposal = await withConflictRetry(async () => {
          const latest = await fetchProject(projectId)
          return proposeAsync({
            projectId,
            expectedProjectVersion: latest.version,
            confirmationPolicy: "REQUIRED",
            items: toProposalItemsInput(preset.items)
          })
        })
        // 同一提议的重试复用同一幂等键
        const approvalIdempotencyKey = crypto.randomUUID()
        const approved = await withConflictRetry(async () => {
          const latest = await fetchProject(projectId)
          return approveAsync({
            projectId,
            expectedProjectVersion: latest.version,
            proposalId: proposal.proposalId,
            proposalVersion: proposal.proposalVersion,
            proposalHash: proposal.proposalHash,
            approvedTargetKeys: allProposalItemKeys(proposal),
            approvalIdempotencyKey
          })
        })
        setState({ phase: "started", stage, error: null })
        return { ok: true, proposal: approved }
      } catch (error) {
        const message = failureMessage(error)
        setState({ phase: "failed", stage, error: message })
        return { ok: false, message }
      }
    },
    [approveAsync, fetchProject, projectId, proposeAsync]
  )

  const reset = useCallback(() => setState(IDLE_STATE), [])

  return {
    state,
    start,
    reset,
    pending: state.phase === "running" || state.phase === "waiting-conflict"
  }
}
