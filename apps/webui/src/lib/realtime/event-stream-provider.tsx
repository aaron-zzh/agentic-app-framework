/**
 * 全局事件 SSE 单例：登录后全应用只建立一条 `GET /events/stream` fetch 连接。
 *
 * 挂在根 layout 的 AuthProvider 内，workspace 与 Studio 共用；收到事件后去重、持久化游标，
 * 再分发给 event-registry 中按类型前缀订阅的消费者。事件仅作变化通知，不写入本地状态。
 *
 * 重连策略：
 * - 网络错误（后端不可达）、5xx、408、429、响应缺少流、流正常结束：指数退避重连，
 *   1s → 2s → 4s → 8s → 16s → 30s 封顶，每次叠加 ±20% 随机抖动；成功建立连接（响应 ok 且有流）后退避计数归零。
 * - 401：复用 backend-client 的单飞刷新；拿到新令牌立即重连，刷新失败或刷新后仍 401 则停止重连
 *   （刷新失败时 auth-store 已清空登录态，ownerId 变为 null 后本连接随之卸载）。
 * - 403 及其余 4xx：本次 effect 停止重连并 console.warn 一次状态码；ownerId 或 scope 变化时 effect 重新建立连接。
 * - 退避等待期间收到 `online` 或页面重新可见（visibilitychange → visible）时跳过剩余等待，立即重连。
 * - 重连中断超过 3s 才显示“正在重连”提示；停止重连后不显示该提示。
 * - 显示提示期间（后端不可达，如重启）把 TanStack Query 置为离线：查询与修改暂停排队，不再发注定失败的请求；
 *   连上后恢复在线，暂停的请求补发，refetchOnReconnect 的查询重取。浏览器本身离线时同样保持离线。
 * @author AaronZZH & Kiro
 */

"use client"

import { onlineManager } from "@tanstack/react-query"
import { WifiOff } from "lucide-react"
import { useEffect, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { refreshBackendToken } from "@/lib/api/rest/backend-client"
import { backendStreamFetch } from "@/lib/api/streaming-client"
import { useAuthStore } from "@/lib/store/auth-store"
import { useOrgStore } from "@/lib/store/org-store"
import { clearRecentEvents, publishEvent } from "./event-registry"
import { acceptEventEnvelope, cursorValue, eventCursorKey, readEventStream } from "./event-stream"

/** 首次重连等待时长，此后每次翻倍。 */
const RECONNECT_BASE_DELAY_MS = 1_000
/** 退避等待上限（抖动前）。 */
const RECONNECT_MAX_DELAY_MS = 30_000
/** 随机抖动比例：实际等待在基准值的 ±20% 内浮动，避免多标签页同时重连。 */
const RECONNECT_JITTER_RATIO = 0.2
/** 连接中断超过该时长才提示，避免短暂重连造成闪烁。 */
const DISCONNECT_NOTICE_DELAY_MS = 3_000

/** connected=已连接；reconnecting=中断后等待或正在重连；stopped=不可恢复错误，本次不再重连。 */
type EventConnectionState = "connected" | "reconnecting" | "stopped"

/** 单次连接结果：ended=曾成功建立连接后结束；failed=未建立连接但可重试；其余为需特殊处理的状态码。 */
type ConnectOutcome =
  | { kind: "ended" }
  | { kind: "failed" }
  | { kind: "unauthorized" }
  | { kind: "rejected"; status: number }

/** 408 与 429 属于临时性拒绝，与 5xx 一样按退避重试；其余 4xx 视为不可恢复。 */
function isRetryableStatus(status: number): boolean {
  if (status === 408 || status === 429) return true
  return status < 400 || status >= 500
}

/** 计算第 attempt 次（从 0 开始）重连的等待时长：指数退避封顶后叠加随机抖动。 */
function reconnectDelay(attempt: number): number {
  const baseDelay = Math.min(RECONNECT_BASE_DELAY_MS * 2 ** attempt, RECONNECT_MAX_DELAY_MS)
  const jitter = 1 + (Math.random() * 2 - 1) * RECONNECT_JITTER_RATIO
  return Math.round(baseDelay * jitter)
}

export function EventStreamProvider({ children }: { children: React.ReactNode }) {
  const ownerId = useAuthStore((state) => state.user?.id ?? null)
  const scope = useOrgStore((state) => state.currentScope)
  const [connectionState, setConnectionState] = useState<EventConnectionState>("connected")
  const [noticeVisible, setNoticeVisible] = useState(false)

  useEffect(() => {
    if (ownerId === null) return
    const cursorKey = eventCursorKey(ownerId, scope)
    let currentCursor = cursorValue(localStorage.getItem(cursorKey))
    const controller = new AbortController()
    const { signal } = controller
    const seenEventIds = new Set<bigint>()
    /** 退避等待期间存在，调用后立即结束等待。 */
    let skipWait: (() => void) | null = null

    const handleEvent = (data: string) => {
      const accepted = acceptEventEnvelope(data, seenEventIds, currentCursor)
      if (accepted === null) return
      if (accepted.cursor > currentCursor) {
        currentCursor = accepted.cursor
        localStorage.setItem(cursorKey, currentCursor.toString())
      }
      publishEvent(accepted.event)
    }

    const waitForReconnect = (delayMs: number) =>
      new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer)
          signal.removeEventListener("abort", finish)
          skipWait = null
          resolve()
        }
        const timer = setTimeout(finish, delayMs)
        signal.addEventListener("abort", finish, { once: true })
        skipWait = finish
      })

    const connectOnce = async (): Promise<ConnectOutcome> => {
      let response: Response
      try {
        response = await backendStreamFetch(
          `/events/stream?after=${encodeURIComponent(currentCursor.toString())}`,
          { headers: { Accept: "text/event-stream" }, signal }
        )
      } catch {
        // 网络错误或后端不可达；中止由调用方根据 signal 判断
        return { kind: "failed" }
      }
      if (response.status === 401) return { kind: "unauthorized" }
      if (!response.ok) {
        return isRetryableStatus(response.status)
          ? { kind: "failed" }
          : { kind: "rejected", status: response.status }
      }
      if (!response.body) return { kind: "failed" }
      setConnectionState("connected")
      try {
        await readEventStream(response, handleEvent)
      } catch {
        // 读取中途断开，与流正常结束一样按已连接后中断处理
      }
      return { kind: "ended" }
    }

    const connect = async () => {
      let attempt = 0
      /** 上次成功连接后是否已刷新过令牌，防止刷新后仍 401 时无限刷新。 */
      let refreshedSinceConnected = false
      while (!signal.aborted) {
        const outcome = await connectOnce()
        if (signal.aborted) return

        if (outcome.kind === "unauthorized") {
          const token = refreshedSinceConnected ? null : await refreshBackendToken()
          refreshedSinceConnected = true
          if (signal.aborted) return
          // 新令牌已写入 axios 默认 Authorization，下一次 backendStreamFetch 自动携带
          if (token) continue
          setConnectionState("stopped")
          return
        }
        if (outcome.kind === "rejected") {
          // biome-ignore lint/suspicious/noConsole: 停止重连属于需排查的异常，仅记录一次状态码
          console.warn(`全局事件 SSE 被拒绝（${outcome.status}），停止重连`)
          setConnectionState("stopped")
          return
        }
        if (outcome.kind === "ended") {
          attempt = 0
          refreshedSinceConnected = false
        }

        setConnectionState("reconnecting")
        await waitForReconnect(reconnectDelay(attempt))
        attempt = Math.min(attempt + 1, 5)
      }
    }

    const reconnectNow = () => skipWait?.()
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") reconnectNow()
    }
    window.addEventListener("online", reconnectNow)
    document.addEventListener("visibilitychange", handleVisibilityChange)

    void connect()
    return () => {
      window.removeEventListener("online", reconnectNow)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      controller.abort()
      clearRecentEvents()
    }
  }, [ownerId, scope])

  const reconnecting = connectionState === "reconnecting"
  useEffect(() => {
    if (!reconnecting) {
      setNoticeVisible(false)
      return
    }
    const timer = setTimeout(() => setNoticeVisible(true), DISCONNECT_NOTICE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [reconnecting])

  // 后端不可达期间暂停 TanStack Query 的请求；卸载或登出时交还浏览器网络状态
  const backendUnreachable = ownerId !== null && noticeVisible
  useEffect(() => {
    onlineManager.setOnline(!backendUnreachable && navigator.onLine)
    return () => onlineManager.setOnline(navigator.onLine)
  }, [backendUnreachable])

  return (
    <>
      {children}
      {ownerId !== null && noticeVisible && (
        <Alert
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-4 z-40 w-auto max-w-sm bg-background/95 shadow-lg"
        >
          <WifiOff />
          <AlertDescription>连接中断，服务端任务继续运行，正在重连…</AlertDescription>
        </Alert>
      )}
    </>
  )
}
