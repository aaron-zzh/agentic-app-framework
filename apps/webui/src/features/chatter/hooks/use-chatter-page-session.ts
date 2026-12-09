/**
 * useChatterPageSession——页面向全局 Chatter 登记专属会话
 *
 * 挂载时登记技能锁定、独立线程 key、页面私有 toolkit 与可选页面上下文，卸载时清除；
 * GlobalChatter 读取登记切换会话，页面无需自己渲染 `<Chatter>`。
 * 登记只存内存（toolkit 为组件对象，不可持久化）。toolkit 须为模块级常量，避免每次渲染重新登记。
 * pageContext 按字段值比较，页面可直接传对象字面量。
 *
 * @example
 * ```tsx
 * useChatterLayoutPreference("panel")
 * useChatterPageSession({
 *   agentSkill: "system.skill.scene-3d-control",
 *   threadStorageKey: "aaf:scene3d-thread-id",
 *   toolkit: sceneControlToolkit,
 *   pageContext: { assetId }
 * })
 * ```
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect } from "react"
import { type ChatterPageSession, useChatterStore } from "@/lib/store/chatter-store"

export function useChatterPageSession({
  agentSkill,
  threadStorageKey,
  toolkit,
  title,
  pageContext,
  suggestions
}: ChatterPageSession): void {
  const setPageSession = useChatterStore((s) => s.setPageSession)
  const assetId = pageContext?.assetId

  useEffect(() => {
    setPageSession({
      agentSkill,
      threadStorageKey,
      toolkit,
      title,
      ...(assetId ? { pageContext: { assetId } } : {}),
      ...(suggestions ? { suggestions } : {})
    })
    return () => setPageSession(null)
  }, [agentSkill, threadStorageKey, toolkit, title, assetId, suggestions, setPageSession])
}
