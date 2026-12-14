/**
 * 画板订阅文档协作通道：打开文档时订阅，换文档或卸载时退订，返回通道状态。
 *
 * @example
 * const channel = useCollabChannel(board.docUid)
 * channel?.status // "idle" | "connecting" | "connected" | "disconnected"
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useEffect, useSyncExternalStore } from "react"
import type { CollabChannelState } from "./collab"
import { useSdocRuntime } from "./SdocRuntimeProvider"

export function useCollabChannel(docUid: string | null): CollabChannelState | undefined {
  const { collab } = useSdocRuntime()

  useEffect(() => {
    if (!docUid) return
    return collab.subscribe(docUid)
  }, [collab, docUid])

  const getSnapshot = useCallback(
    () => (docUid ? collab.getChannel(docUid) : undefined),
    [collab, docUid]
  )
  return useSyncExternalStore(collab.onChange, getSnapshot, () => undefined)
}
