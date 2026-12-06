/**
 * 一键生成单步能力：按预置创建生成提议、全选目标并批准启动，复用项目生成提议的既有 mutation。
 *
 * <p>每一步前读取项目最新版本作为 expectedProjectVersion；不重试，409 由调用方决定等待下次空闲。
 *
 * @example
 * const run = useOneClickGeneration(project.id)
 * const result = await run(preset)
 * if (!result.ok && !result.conflict) openProposalPanel(preset)
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback } from "react"
import {
  type AigcProjectGenerationProposal,
  useApproveAndStartAigcProjectGeneration,
  useFetchAigcProject,
  useProposeAigcProjectGeneration
} from "@/lib/api/rest/ai/aigc"
import type { OneClickProposalPreset } from "./object-default-instruction"
import { allProposalItemKeys, isConflictError, toProposalItemsInput } from "./one-click-generation"

export type OneClickGenerationResult =
  | { ok: true; proposal: AigcProjectGenerationProposal }
  | { ok: false; conflict: boolean; message: string }

function failureMessage(error: unknown): string {
  return error instanceof Error ? error.message : "一键生成失败，请稍后重试"
}

export function useOneClickGeneration(projectId: number) {
  const proposeAsync = useProposeAigcProjectGeneration().mutateAsync
  const approveAsync = useApproveAndStartAigcProjectGeneration().mutateAsync
  const fetchProject = useFetchAigcProject()

  return useCallback(
    async (preset: OneClickProposalPreset): Promise<OneClickGenerationResult> => {
      try {
        const beforePropose = await fetchProject(projectId)
        const proposal = await proposeAsync({
          projectId,
          expectedProjectVersion: beforePropose.version,
          confirmationPolicy: "REQUIRED",
          items: toProposalItemsInput(preset.items)
        })
        const beforeApprove = await fetchProject(projectId)
        const approved = await approveAsync({
          projectId,
          expectedProjectVersion: beforeApprove.version,
          proposalId: proposal.proposalId,
          proposalVersion: proposal.proposalVersion,
          proposalHash: proposal.proposalHash,
          approvedTargetKeys: allProposalItemKeys(proposal),
          // 每个提议生成一次批准幂等键
          approvalIdempotencyKey: crypto.randomUUID()
        })
        return { ok: true, proposal: approved }
      } catch (error) {
        return { ok: false, conflict: isConflictError(error), message: failureMessage(error) }
      }
    },
    [approveAsync, fetchProject, projectId, proposeAsync]
  )
}
