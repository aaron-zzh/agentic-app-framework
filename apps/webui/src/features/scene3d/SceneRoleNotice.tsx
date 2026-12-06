"use client"

/**
 * 3D 场景角色未绑定提示（AAF-130 #13012）。
 *
 * 后端在 SSE 开始前返回 `EXECUTION_ROUTE_SKILL_NOT_AVAILABLE` 时，AgUiChatProvider 会写入一条运行记录；
 * 本组件只认挂载之后产生的记录，避免沿用其他页面的旧记录，并给出角色库入口。下次 run 开始时记录被清空。
 *
 * @author AaronZZH & Kiro
 */

import { TriangleAlert } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ROUTE_SKILL_NOT_AVAILABLE_ENTRY_TYPE } from "@/features/livechat/runtime/ag-ui-runtime"
import { useAgentRunStore } from "@/features/livechat/runtime/agent-run-store"

/** 角色库入口 */
export const ROLE_LIBRARY_HREF = "/settings/assistant-roles"

export function SceneRoleNotice() {
  const [mountedAt] = useState(() => Date.now())
  const unbound = useAgentRunStore((s) =>
    s.entries.some(
      (entry) => entry.type === ROUTE_SKILL_NOT_AVAILABLE_ENTRY_TYPE && entry.timestamp >= mountedAt
    )
  )
  if (!unbound) return null

  return (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertTitle>3D 场景角色未绑定</AlertTitle>
      <AlertDescription>你的助理中没有可用的"3D 场景"角色，请到角色库绑定后重试。</AlertDescription>
      <AlertAction>
        <Button
          variant="outline"
          size="xs"
          nativeButton={false}
          render={<Link href={ROLE_LIBRARY_HREF} />}
        >
          前往角色库
        </Button>
      </AlertAction>
    </Alert>
  )
}
