/**
 * Chatter AG-UI 路径、线程共享状态与本次 run 调用参数的纯构造逻辑。
 *
 * 两者按 AG-UI 协议语义分开：`state` 只放页面感知上下文（pageId / preset），
 * `forwardedProps` 放本次 run 的调用参数（assistantId / taskModelSelection / pageContext）。
 * 线程存储 key 与 toolkit 合并规则也在此处，供 AgUiChatProvider 复用。
 * @author AaronZZH & Kiro
 */

import type { Toolkit } from "@assistant-ui/react"
import { renderUiBlockToolkit } from "@/features/chatter/runtime/ui-block/render-ui-block-toolkit"
import {
  type ChatterPageContext,
  type ChatterTarget,
  DEFAULT_TASK_MODEL_SELECTION,
  type TaskModelSelection
} from "@/features/chatter/types"
import { aigcToolkit } from "@/features/livechat/enhance/AigcGenerateToolUI"

/** 普通登录会话默认的线程存储 key（sessionStorage）。 */
export const DEFAULT_CHATTER_THREAD_STORAGE_KEY = "aaf:chatter-thread-id"

/** 解析线程存储 key：页面传入独立 key 时使用该 key，否则使用默认 key。 */
export function resolveChatterThreadStorageKey(threadStorageKey?: string): string {
  return threadStorageKey ?? DEFAULT_CHATTER_THREAD_STORAGE_KEY
}

/** 构建登录会话的 toolkit：默认 toolkit 与页面私有 toolkit 合并，不传时只有默认 toolkit。 */
export function buildChatterToolkit(toolkit?: Toolkit): Toolkit {
  return { ...aigcToolkit, ...renderUiBlockToolkit, ...toolkit }
}

interface ChatterPageRuntimeConfig {
  preset?: string
  agentRole?: string
}

interface BuildChatterStateOptions {
  currentPageId?: string | null
  pageConfig?: ChatterPageRuntimeConfig
}

type BuildChatterForwardedPropsOptions =
  | {
      scope: "global"
      target: ChatterTarget
      taskModelSelection?: TaskModelSelection
      /** 页面会话上下文，仅 ai 目标携带为 `pageContext`（后端白名单 assetId）。 */
      pageContext?: ChatterPageContext
    }
  | {
      scope: "project"
      projectId: number
      assistantId: string
      taskModelSelection?: TaskModelSelection
    }

/** 构建 AG-UI `state`：仅页面感知上下文，可被服务端 STATE_SNAPSHOT 回吐。 */
export function buildChatterState({
  currentPageId,
  pageConfig
}: BuildChatterStateOptions): Record<string, unknown> {
  return {
    pageId: currentPageId,
    preset: pageConfig?.preset
  }
}

/** 构建 AG-UI `forwardedProps`：本次 run 的一次性调用参数。 */
export function buildChatterForwardedProps(
  options: BuildChatterForwardedPropsOptions
): Record<string, unknown> {
  if (options.scope === "project") {
    return {
      projectId: options.projectId,
      assistantId: options.assistantId,
      taskModelSelection: options.taskModelSelection ?? DEFAULT_TASK_MODEL_SELECTION
    }
  }

  const { target, taskModelSelection, pageContext } = options

  // guest 仅由 Provider 注入协议所需 mode，不携带登录 AI 路由参数。
  if (target.type === "guest") return {}

  const usesAssistantRuntime = target.type === "ai"
  const effectiveTaskModelSelection = usesAssistantRuntime
    ? (taskModelSelection ?? DEFAULT_TASK_MODEL_SELECTION)
    : undefined
  const assistantId = target.assistantId
  // Role 必须与 Assistant ID 原子发送；缺任一项时由后端在目标 Assistant 内走 AUTO Route。
  const role =
    usesAssistantRuntime && target.assistantId && target.agentRole
      ? { key: target.agentRole }
      : undefined
  const skill = usesAssistantRuntime && target.agentSkill ? { code: target.agentSkill } : undefined
  const assetId = usesAssistantRuntime ? pageContext?.assetId : undefined

  return {
    ...(assistantId ? { assistantId } : {}),
    ...(effectiveTaskModelSelection ? { taskModelSelection: effectiveTaskModelSelection } : {}),
    ...(role ? { role } : {}),
    ...(skill ? { skill } : {}),
    ...(assetId ? { pageContext: { assetId } } : {})
  }
}

/** 解析 Chatter 使用的 AG-UI API 路径。 */
export function resolveChatterAguiPath(target: ChatterTarget): string {
  if (target.type === "guest") {
    return "/public/customer-service/run"
  }
  if (target.type === "kiro") {
    return "/autodev/kiro/run"
  }
  return "/agui/run"
}
