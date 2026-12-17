/**
 * 画板头部的保存状态：由该文档最近一次保存类修改（mutationKey 为 sdocQueryKeys.save()，变量带 uid）与网络状态推出，
 * 交给语义组件 sense.save-status 显示。服务端状态仍由 TanStack Query 管理，这里只读不存。
 * - 离线（浏览器 offline）优先显示离线；
 * - 最近一次保存进行中为保存中，失败为保存失败（悬停看原因）；
 * - 否则为已保存，时间取最近一次成功保存，没有时取文档的更新时间。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { type Mutation, useMutationState } from "@tanstack/react-query"
import { useSyncExternalStore } from "react"
import { sdocQueryKeys } from "../data/queries"
import type { SaveStatusProps } from "../sense-ui/widgets/save-status"

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange)
  window.addEventListener("offline", onChange)
  return () => {
    window.removeEventListener("online", onChange)
    window.removeEventListener("offline", onChange)
  }
}

function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  )
}

function uidOf(mutation: Mutation<unknown, Error, unknown, unknown>): string | undefined {
  const variables = mutation.state.variables
  return typeof variables === "object" && variables !== null && "uid" in variables
    ? String((variables as { uid: unknown }).uid)
    : undefined
}

export function useSaveStatus(
  docUid: string | null,
  updatedAt: string | undefined
): SaveStatusProps {
  const online = useOnline()
  const saves = useMutationState({
    filters: {
      mutationKey: sdocQueryKeys.save(),
      predicate: (mutation) => docUid !== null && uidOf(mutation) === docUid
    },
    select: (mutation) => ({
      status: mutation.state.status,
      submittedAt: mutation.state.submittedAt,
      error: mutation.state.error
    })
  })
  const latest = saves.reduce<(typeof saves)[number] | undefined>(
    (last, item) => (!last || item.submittedAt >= last.submittedAt ? item : last),
    undefined
  )
  const lastSuccess = saves
    .filter((item) => item.status === "success")
    .reduce((max, item) => Math.max(max, item.submittedAt), 0)

  if (!online) return { state: "offline" }
  if (latest?.status === "pending") return { state: "saving" }
  if (latest?.status === "error") {
    return { state: "error", message: latest.error?.message ?? "保存失败，请重试" }
  }
  const fallback = updatedAt ? Date.parse(updatedAt) : Number.NaN
  return {
    state: "saved",
    savedAt: lastSuccess || (Number.isNaN(fallback) ? undefined : fallback)
  }
}
