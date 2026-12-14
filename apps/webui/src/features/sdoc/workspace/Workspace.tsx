/**
 * 工作区模块：多画板布局；工作区为空时打开欢迎文档（由应用结构文档注入）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect } from "react"
import { WorkspaceGrid } from "./WorkspaceGrid"
import { useWorkspaceStore } from "./workspace-store"

export interface WorkspaceProps {
  /** 工作区为空时打开的欢迎文档 */
  welcomeDocUid: string
}

export function Workspace({ welcomeDocUid }: WorkspaceProps) {
  const ensureOpened = useWorkspaceStore((s) => s.ensureOpened)

  useEffect(() => {
    if (welcomeDocUid) ensureOpened(welcomeDocUid)
  }, [ensureOpened, welcomeDocUid])

  return (
    <div className="absolute inset-0 p-3 pb-20">
      <WorkspaceGrid />
    </div>
  )
}
