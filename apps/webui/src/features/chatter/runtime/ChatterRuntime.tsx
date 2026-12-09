/**
 * ChatterRuntime——统一 runtime 分发
 * - target.type=ai/guest/kiro：AgUiChatProvider（AG-UI SSE 协议）
 * - target.type=user：LivechatProvider（WebSocket IM）
 *
 * AgUi 实现统一由 livechat/runtime/ag-ui-runtime 提供，无重复逻辑
 *
 * @author AaronZZH & Kiro
 */

"use client"

import type { Toolkit } from "@assistant-ui/react"
import { type ReactNode, useMemo } from "react"
import type {
  ChatterDisplayPreferences,
  ChatterPageContext,
  ChatterProjectContext,
  ChatterTarget,
  TaskModelSelection
} from "@/features/chatter/types"
import { LivechatProvider } from "@/features/livechat/LivechatProvider"
import { AgUiChatProvider } from "@/features/livechat/runtime/ag-ui-runtime"
import { buildApiUrl } from "@/lib/api/config"
import { useChatterStore } from "@/lib/store/chatter-store"
import {
  buildChatterForwardedProps,
  buildChatterState,
  resolveChatterAguiPath
} from "./chatter-runtime-state"

/** 构建对话端点 URL。 */
function buildAguiUrl(target: ChatterTarget): string {
  return buildApiUrl(resolveChatterAguiPath(target))
}

interface ChatterRuntimeProps {
  target: ChatterTarget
  persist?: boolean
  sessionId?: string
  projectContext?: ChatterProjectContext
  /** 普通登录会话的线程存储 key，透传给 AgUiChatProvider。 */
  threadStorageKey?: string
  /** 页面私有 toolkit，透传给 AgUiChatProvider 与默认 toolkit 合并。 */
  toolkit?: Toolkit
  /** 页面会话上下文，随普通登录会话的 forwardedProps.pageContext 提交；项目会话不携带。 */
  pageContext?: ChatterPageContext
  taskModelSelection?: TaskModelSelection
  displayPreferences: ChatterDisplayPreferences
  children: ReactNode
}

/**
 * 统一 runtime Provider
 * - AI/Kiro → AgUiChatProvider（/agui/runs 或 /autodev/kiro/run）
 * - user    → LivechatProvider（WebSocket IM）
 *
 * 匿名访客使用 guest 专用公开 session/history/run 端点，线程由 HttpOnly cookie 绑定；
 * 登录 AI/Kiro 继续使用原有会话与 AG-UI 链路。
 */
export function ChatterRuntime({
  target,
  sessionId,
  projectContext,
  threadStorageKey,
  toolkit,
  pageContext,
  taskModelSelection,
  displayPreferences,
  children
}: ChatterRuntimeProps) {
  const currentPageId = useChatterStore((s) => s.currentPageId)
  const configs = useChatterStore((s) => s.configs)
  const pageConfig = currentPageId ? configs[currentPageId] : undefined
  const aguiUrl = useMemo(() => buildAguiUrl(target), [target])

  const initialState = useMemo(
    () => buildChatterState({ currentPageId, pageConfig }),
    [pageConfig, currentPageId]
  )

  const forwardedProps = useMemo(
    () =>
      projectContext
        ? buildChatterForwardedProps({
            scope: "project",
            projectId: projectContext.projectId,
            assistantId: projectContext.assistantId,
            taskModelSelection
          })
        : buildChatterForwardedProps({
            scope: "global",
            target,
            taskModelSelection,
            pageContext
          }),
    [projectContext, target, taskModelSelection, pageContext]
  )

  // user 类型走 IM WebSocket
  if (target.type === "user" && target.userId && sessionId) {
    return (
      <LivechatProvider
        config={{
          type: "im",
          userId: target.userId,
          sessionId,
          sessionType: "im"
        }}
      >
        {children}
      </LivechatProvider>
    )
  }

  // AI / Guest / Kiro 走统一 AgUiChatProvider；模式 key 保证认证切换与线程存储 key 切换时线程完全重建。
  const guestMode = target.type === "guest"
  return (
    <AgUiChatProvider
      key={
        guestMode
          ? "guest"
          : `authenticated:${projectContext?.threadId ?? threadStorageKey ?? "global"}`
      }
      url={aguiUrl}
      initialState={guestMode ? undefined : initialState}
      forwardedProps={guestMode ? undefined : forwardedProps}
      fixedThreadId={projectContext?.threadId}
      threadStorageKey={threadStorageKey}
      toolkit={toolkit}
      showThinking={guestMode ? false : displayPreferences.showThinking}
      guestMode={guestMode}
    >
      {children}
    </AgUiChatProvider>
  )
}
