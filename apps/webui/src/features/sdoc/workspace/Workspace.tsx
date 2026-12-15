/**
 * 工作区模块：1～5 个画板。工作区本身是一份文档（类型「工作区」），由应用结构经 props.source 注入引用：
 * - 视图：按工作区文档注册的视图呈现，bento 为自由排列（BentoWorkspace），panels 为分栏（WorkspaceGrid）；
 *   用户切换的视图记在工作区界面状态，没切换过时用文档的默认视图；
 * - 内容：工作区为空时打开欢迎文档。
 * 文档经 TanStack Query 读取，内容按类型「工作区」的 zod（workspaceContentSchema）校验。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useMemo } from "react"
import type { z } from "zod"
import type { workspaceProps } from "../data/module-props"
import { useSdocDoc } from "../data/queries"
import { workspaceContentSchema } from "../runtime/content-schemas"
import { sdocDebug } from "../runtime/debug-log"
import { defaultViewOf, viewsOf } from "../runtime/RenderEngine"
import { useGuideAnchor } from "../sense-ui/core/anchor"
import { BentoWorkspace } from "./BentoWorkspace"
import { WorkspaceGrid } from "./WorkspaceGrid"
import { useWorkspaceStore, WORKSPACE_VIEWS, type WorkspaceViewKey } from "./workspace-store"

/** 属性类型取自模块定义同一份 zod（module-props 的 workspaceProps） */
export type WorkspaceProps = z.input<typeof workspaceProps>

function isWorkspaceView(value: string | null | undefined): value is WorkspaceViewKey {
  return (
    value !== null && value !== undefined && (WORKSPACE_VIEWS as readonly string[]).includes(value)
  )
}

export function Workspace({ source }: WorkspaceProps) {
  const { data: doc } = useSdocDoc(source || null)
  const chosen = useWorkspaceStore((s) => s.view)
  const ensureOpened = useWorkspaceStore((s) => s.ensureOpened)

  const parsed = useMemo(() => (doc ? workspaceContentSchema.safeParse(doc.content) : null), [doc])
  const welcomeDocUid = parsed?.success ? parsed.data.welcomeDocUid : undefined

  useEffect(() => {
    if (parsed && !parsed.success) sdocDebug.warn("workspace", "工作区文档内容不合法", parsed.error)
  }, [parsed])

  useEffect(() => {
    if (welcomeDocUid) ensureOpened(welcomeDocUid)
  }, [ensureOpened, welcomeDocUid])

  // 用户切换过且文档注册了的视图优先，否则用文档的默认视图；文档未读到时先用分栏
  const registered = doc ? viewsOf(doc) : []
  const fallback = doc ? defaultViewOf(doc) : null
  const view: WorkspaceViewKey =
    isWorkspaceView(chosen) && registered.includes(chosen)
      ? chosen
      : isWorkspaceView(fallback)
        ? fallback
        : "panels"

  const anchorRef = useGuideAnchor<HTMLDivElement>("workspace")

  return (
    <div ref={anchorRef} className="absolute inset-0 p-3 pb-20">
      {view === "bento" ? <BentoWorkspace /> : <WorkspaceGrid />}
    </div>
  )
}
