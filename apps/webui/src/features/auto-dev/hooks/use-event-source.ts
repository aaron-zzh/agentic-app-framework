/**
 * 订阅一条 SSE 流，按事件名分发 JSON 内容。
 *
 * 后端用具名事件，所以必须逐个事件名注册监听，onmessage 收不到。带 Cookie 认证；断线后浏览器自动重连，
 * 并带上最后收到的 Last-Event-ID，后端据此续传。
 *
 * @example
 * useEventSource(url, ["task", "snapshot"], (name, data) => { ... })
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useRef } from "react"
import { buildSseUrl } from "@/lib/api/config"

type SseHandler = (name: string, data: unknown) => void

/**
 * @param path 相对后端 API 的路径，为空时不连接
 * @param names 要监听的事件名，内容变化会重建连接
 */
export function useEventSource(
  path: string | null,
  names: readonly string[],
  onMessage: SseHandler
): void {
  // 用 ref 保存回调，避免回调引用变化导致连接反复重建
  const handlerRef = useRef(onMessage)
  handlerRef.current = onMessage
  const nameKey = names.join(",")

  useEffect(() => {
    if (!path) {
      return
    }
    const source = new EventSource(buildSseUrl(path), { withCredentials: true })
    for (const name of nameKey.split(",")) {
      source.addEventListener(name, (event) => {
        try {
          handlerRef.current(name, JSON.parse((event as MessageEvent<string>).data))
        } catch {
          // 非 JSON 内容忽略，不中断连接
        }
      })
    }
    return () => source.close()
  }, [path, nameKey])
}
