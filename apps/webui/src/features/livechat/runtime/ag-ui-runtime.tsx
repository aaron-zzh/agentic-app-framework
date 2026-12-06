/**
 * AG-UI Runtime Provider——AI 助理对话的 runtime 配置
 * 使用 @ag-ui/client HttpAgent 对接后端 AG-UI SSE 端点，
 * 通过 useAgUiRuntime 将事件流转为 assistant-ui 可消费的 runtime
 *
 * 支持自定义端点 url、线程共享状态（state）与本次 run 调用参数（forwardedProps），供 ChatterRuntime 复用
 *
 * @author AaronZZH & Kiro
 */

"use client"

import {
  AssistantRuntimeProvider,
  type AttachmentAdapter,
  AuiConfig,
  type CompleteAttachment,
  CompositeAttachmentAdapter,
  type FeedbackAdapter,
  type PendingAttachment,
  SimpleTextAttachmentAdapter,
  type ThreadMessage,
  type Toolkit,
  Tools,
  useVoiceControls
} from "@assistant-ui/react"
import { type UseAgUiThreadListAdapter, useAgUiRuntime } from "@assistant-ui/react-ag-ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { backendApi, getBackendRequestContextHeaders } from "@/lib/api/rest/backend-client"
import { ForwardedPropsHttpAgent } from "./forwarded-props-http-agent"

/** 文件上传返回结构（StoredFile）。 */
interface StoredFile {
  fileId: number
  url: string
  key: string
  originalName: string
  mimeType: string | null
  size: number
  contentHash: string | null
  uploaderId: number | null
}

const MAX_IMAGE_ATTACHMENT_BYTES = 20 * 1024 * 1024
const MAX_TEXT_ATTACHMENT_BYTES = 1024 * 1024
const MAX_DOCUMENT_ATTACHMENT_BYTES = 20 * 1024 * 1024

/** 上传图片到 OSS；URL 作为 AG-UI source，filename 承载服务端文件 key。 */
export class OssImageAttachmentAdapter implements AttachmentAdapter {
  accept = "image/jpeg,image/png,image/webp,image/gif"

  async add({ file }: { file: File }): Promise<PendingAttachment> {
    if (file.size > MAX_IMAGE_ATTACHMENT_BYTES) {
      throw new Error("图片不能超过 20MB")
    }
    return {
      id: crypto.randomUUID(),
      type: "image",
      name: file.name,
      contentType: file.type,
      file,
      status: { type: "requires-action", reason: "composer-send" }
    }
  }

  async send(attachment: PendingAttachment): Promise<CompleteAttachment> {
    const form = new FormData()
    form.append("file", attachment.file)
    const vo = await backendApi.post<StoredFile>("/system/files/upload", form, {
      headers: { "Content-Type": undefined as unknown as string }
    })
    return {
      ...attachment,
      status: { type: "complete" },
      content: [
        {
          type: "file",
          data: vo.url,
          mimeType: vo.mimeType ?? attachment.contentType ?? "application/octet-stream",
          filename: vo.key
        }
      ]
    }
  }

  async remove() {}
}

/**
 * 上传文档（PDF/DOCX/Markdown/HTML/TXT）到 OSS；filename 承载服务端文件 key，服务端按 mimeType 分流到
 * {@code DocumentAttachmentGuardService} 解析（AAF-114 #11410）。react-ag-ui 按 mimeType 把非图片 file
 * part 映射为 AG-UI {@code document} content part，与 {@link OssImageAttachmentAdapter} 结构一致，仅
 * accept 与大小限制不同。
 */
export class OssDocumentAttachmentAdapter implements AttachmentAdapter {
  accept =
    "application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.pdf,.docx,.md,.markdown,.html,.htm,.txt"

  async add({ file }: { file: File }): Promise<PendingAttachment> {
    if (file.size > MAX_DOCUMENT_ATTACHMENT_BYTES) {
      throw new Error("文档不能超过 20MB")
    }
    return {
      id: crypto.randomUUID(),
      type: "document",
      name: file.name,
      contentType: file.type,
      file,
      status: { type: "requires-action", reason: "composer-send" }
    }
  }

  async send(attachment: PendingAttachment): Promise<CompleteAttachment> {
    const form = new FormData()
    form.append("file", attachment.file)
    const vo = await backendApi.post<StoredFile>("/system/files/upload", form, {
      headers: { "Content-Type": undefined as unknown as string }
    })
    return {
      ...attachment,
      status: { type: "complete" },
      content: [
        {
          type: "file",
          data: vo.url,
          mimeType: vo.mimeType ?? attachment.contentType ?? "application/octet-stream",
          filename: vo.key
        }
      ]
    }
  }

  async remove() {}
}

class LimitedTextAttachmentAdapter extends SimpleTextAttachmentAdapter {
  override accept =
    "text/plain,text/html,text/markdown,text/csv,text/xml,text/json,text/css,application/json,.txt,.md,.markdown,.csv,.json,.html,.xml,.css"

  override async add({ file }: { file: File }): Promise<PendingAttachment> {
    if (file.size > MAX_TEXT_ATTACHMENT_BYTES) {
      throw new Error("文本附件不能超过 1MB")
    }
    return super.add({ file })
  }
}

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import {
  buildChatterToolkit,
  resolveChatterThreadStorageKey
} from "@/features/chatter/runtime/chatter-runtime-state"
import { buildApiUrl } from "@/lib/api/config"
import {
  type AafAiTaskEvent,
  type ChatMessageVO,
  chatApi,
  chatKeys,
  getGuestMessages,
  resolveGuestSession,
  taskKeys,
  useArchiveSession,
  useChatSessions,
  useCreateSession,
  useDeleteSession,
  useRenameSession,
  useUnarchiveSession
} from "@/lib/api/rest/ai"
import { useAuthStore } from "@/lib/store/auth-store"
import { getOrCreateAnonymousId } from "@/lib/utils/anonymous-id"
import { OmniVoiceAdapter } from "@/lib/voice/omni-voice-adapter"
import { useAgentRunStore } from "./agent-run-store"
import { applyJsonPatch, type JsonPatchOperation } from "./json-patch"

const DEFAULT_AGENT_URL = buildApiUrl("/agui/run")
const GUEST_SESSION_QUERY_KEY = ["guest-customer-service-session"] as const

/** `aaf.task.promoted` 的 shape 对应的对话流提示；shape 缺省时用通用文案。 */
const PROMOTION_SHAPE_MESSAGES: Record<string, string> = {
  STEPS: "已转为任务，按步骤执行",
  DELEGATE: "已转为任务，由多个角色分工协作"
}

/** `aaf.task.promoted` 的 trigger=TOOL_GATE（需授权工具触发网关自动升级）时的提示。 */
const TOOL_GATE_PROMOTION_MESSAGE = "该操作需要你审批，已转为任务"

/** 判断未知值是否为普通对象。 */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

const CHAT_SESSION_NOT_FOUND_CODE = 1003000

/** 判断响应是否表示本地缓存的聊天会话已失效。 */
async function isChatSessionNotFound(response: Response): Promise<boolean> {
  if (response.ok) return false

  try {
    const payload: unknown = await response.clone().json()
    return isObject(payload) && payload.code === CHAT_SESSION_NOT_FOUND_CODE
  } catch {
    return false
  }
}

/** 用新建的服务端线程重放同一条 AG-UI 请求。 */
function replaceRunThreadId(requestInit: RequestInit, threadId: string): RequestInit | undefined {
  if (typeof requestInit.body !== "string") return undefined

  try {
    const payload: unknown = JSON.parse(requestInit.body)
    if (!isObject(payload)) return undefined
    return { ...requestInit, body: JSON.stringify({ ...payload, threadId }) }
  } catch {
    return undefined
  }
}

/**
 * 认证聊天请求仅在服务端确认旧会话不存在时，创建会话并重试原消息一次。
 *
 * 首次请求未通过服务端线程校验，因而不会持久化用户消息；重试复用原 runId、消息和调用参数不会重复执行。
 */
async function fetchAuthenticatedRun(
  requestUrl: RequestInfo | URL,
  requestInit: RequestInit = {},
  recoverThread: () => Promise<string>
): Promise<Response> {
  const headers = new Headers(getBackendRequestContextHeaders())
  new Headers(requestInit.headers).forEach((value, name) => {
    headers.set(name, value)
  })
  headers.set("Accept", "text/event-stream, application/json")
  const initialRequest = { ...requestInit, headers }
  const response = await fetch(requestUrl, initialRequest)
  const sessionNotFound = await isChatSessionNotFound(response)
  if (!sessionNotFound) return response

  if (!replaceRunThreadId(initialRequest, "")) return response

  const threadId = await recoverThread()
  const retryRequest = replaceRunThreadId(initialRequest, threadId)
  if (!retryRequest) throw new Error("AI 会话重试请求格式无效")
  return fetch(requestUrl, retryRequest)
}

/** 匿名客服只发送纯文本消息，剔除附件、工具结果与客户端上下文。 */
function sanitizeGuestMessages(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error("匿名客服消息格式无效")
  return value.map((message) => {
    if (!isObject(message) || typeof message.role !== "string") {
      throw new Error("匿名客服消息格式无效")
    }

    const content = message.content
    let textContent: string | { type: "text"; text: string }[]
    if (typeof content === "string") {
      textContent = content
    } else if (Array.isArray(content)) {
      textContent = content.map((part) => {
        if (!isObject(part) || part.type !== "text" || typeof part.text !== "string") {
          throw new Error("匿名客服仅支持文本消息")
        }
        return { type: "text" as const, text: part.text }
      })
    } else {
      throw new Error("匿名客服仅支持文本消息")
    }

    return {
      ...(typeof message.id === "string" ? { id: message.id } : {}),
      role: message.role,
      content: textContent
    }
  })
}

/** 匿名 run 仅携带 HttpOnly cookie，并在网络边界移除登录态执行参数。 */
function fetchGuestRun(
  requestUrl: RequestInfo | URL,
  requestInit: RequestInit = {},
  sessionThreadId: string | undefined
): Promise<Response> {
  if (typeof requestInit.body !== "string") {
    return Promise.reject(new Error("匿名客服请求格式无效"))
  }

  let source: unknown
  try {
    source = JSON.parse(requestInit.body)
  } catch {
    return Promise.reject(new Error("匿名客服请求格式无效"))
  }
  if (!isObject(source)) {
    return Promise.reject(new Error("匿名客服请求格式无效"))
  }
  if (!sessionThreadId) {
    return Promise.reject(new Error("匿名客服会话尚未就绪"))
  }

  const body = {
    // assistant-ui 可能保留内部默认 threadId；匿名客服只信任 /session 返回的服务端线程。
    threadId: sessionThreadId,
    runId: source.runId,
    forwardedProps: {},
    messages: sanitizeGuestMessages(source.messages)
  }
  return fetch(requestUrl, {
    ...requestInit,
    body: JSON.stringify(body),
    credentials: "include"
  })
}

/** 将后端历史消息转换为 assistant-ui 线程消息。 */
function toThreadMessages(messages: ChatMessageVO[]): ThreadMessage[] {
  return messages.map((message) => ({
    id: String(message.id),
    role: message.role === "user" ? ("user" as const) : ("assistant" as const),
    content: [{ type: "text" as const, text: message.content }],
    createdAt: new Date(message.createTime),
    ...(message.role !== "user" && {
      status: { type: "complete" as const, reason: "stop" as const }
    }),
    ...(message.role === "user" && { attachments: [] }),
    metadata: { custom: {} }
  })) as ThreadMessage[]
}

interface AgUiChatProviderProps {
  children: ReactNode
  /** 是否使用匿名客服专用 session、history 与 AG-UI 链路。 */
  guestMode?: boolean
  /** 自定义端点 URL，默认 /agui/run */
  url?: string
  /**
   * 线程级共享状态（AG-UI `state`）——只放页面感知上下文这类真正的状态。
   *
   * 调用参数不要放这里，放 {@link AgUiChatProviderProps.forwardedProps}。
   */
  initialState?: Record<string, unknown>
  /** 本次 run 的一次性调用参数（AG-UI `forwardedProps`）：assistantId、taskModelSelection 等。 */
  forwardedProps?: Record<string, unknown>
  /** 非 guest 模式的初始线程 ID。 */
  initialThreadId?: string
  /** 服务端受控固定线程；存在时不读取/写入 storage、不列举或创建普通会话。 */
  fixedThreadId?: string
  /** 新建会话回调（默认调用 chatApi.createSession） */
  onNewThread?: () => Promise<void>
  /** 是否显示服务端允许公开的 reasoning 内容，默认 true。 */
  showThinking?: boolean
  /** 普通登录会话的线程存储 key，默认 `aaf:chatter-thread-id`；传入独立 key 时与其他页面的会话互不共享。 */
  threadStorageKey?: string
  /** 页面私有 toolkit，与默认 toolkit 合并；guest 模式不注入任何 toolkit。 */
  toolkit?: Toolkit
}

/**
 * AG-UI 对话 Provider
 * 包裹子组件，提供 AI 助理对话 runtime（SSE 流式通信）
 */
export function AgUiChatProvider({
  children,
  guestMode = false,
  url,
  initialState,
  forwardedProps,
  initialThreadId,
  fixedThreadId,
  onNewThread,
  showThinking = true,
  threadStorageKey,
  toolkit
}: AgUiChatProviderProps) {
  // 将 initialState / forwardedProps 序列化为稳定字符串，避免每次渲染对象引用不同导致 agent 重建
  const initialStateKey = JSON.stringify(initialState)
  const forwardedPropsKey = JSON.stringify(forwardedProps)
  const accessToken = useAuthStore((s) => s.accessToken)
  const queryClient = useQueryClient()
  const guestThreadIdRef = useRef<string | undefined>(undefined)
  const sessionRecoveryRef = useRef<() => Promise<string>>(() =>
    Promise.reject(new Error("AI 会话恢复尚未就绪"))
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: initialState/forwardedProps 通过序列化 key 跟踪
  const agent = useMemo(() => {
    return new ForwardedPropsHttpAgent(
      {
        url: url ?? DEFAULT_AGENT_URL,
        initialState: guestMode ? {} : (initialState ?? {}),
        headers: !guestMode && accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        ...(guestMode
          ? {
              fetch: (requestUrl: RequestInfo | URL, requestInit?: RequestInit) =>
                fetchGuestRun(requestUrl, requestInit, guestThreadIdRef.current)
            }
          : !fixedThreadId
            ? {
                fetch: (requestUrl: RequestInfo | URL, requestInit?: RequestInit) =>
                  fetchAuthenticatedRun(requestUrl, requestInit, () => sessionRecoveryRef.current())
              }
            : {})
      },
      guestMode
        ? {}
        : {
            ...forwardedProps,
            mode: "CHAT",
            anonymousId: getOrCreateAnonymousId()
          }
    )
  }, [url, initialStateKey, forwardedPropsKey, accessToken, guestMode, fixedThreadId])

  // 当前 threadId——登录模式由会话列表校验，guest 模式仅信任公开 session 接口。
  const THREAD_KEY = resolveChatterThreadStorageKey(threadStorageKey)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const guestSessionQuery = useQuery({
    queryKey: GUEST_SESSION_QUERY_KEY,
    queryFn: resolveGuestSession,
    enabled: guestMode,
    refetchOnMount: "always"
  })

  const [currentThreadId, setCurrentThreadId] = useState<string | undefined>(() => {
    if (guestMode) return undefined
    if (fixedThreadId) return fixedThreadId
    return (
      initialThreadId ??
      (typeof window !== "undefined"
        ? (sessionStorage.getItem(THREAD_KEY) ?? undefined)
        : undefined)
    )
  })

  // guest/auth Provider 由上层 mode key 强制重建，挂载时清空跨 runtime 的瞬时 UI 状态。
  useEffect(() => {
    useAgentRunStore.setState({
      phase: "idle",
      activeTool: null,
      entries: [],
      suggestions: [],
      aigcTasks: [],
      subTaskActivities: {},
      selectedRole: null,
      currentThreadId: undefined,
      diagnostic: {}
    })
  }, [])

  useEffect(() => {
    const sessionThreadId =
      guestMode && guestSessionQuery.isFetchedAfterMount
        ? guestSessionQuery.data?.threadId
        : undefined
    guestThreadIdRef.current = sessionThreadId
  }, [guestMode, guestSessionQuery.data?.threadId, guestSessionQuery.isFetchedAfterMount])

  // guest 与项目受控线程均不读写登录 sessionStorage，也不把服务端线程复制到 Zustand。
  useEffect(() => {
    if (guestMode || fixedThreadId) {
      useAgentRunStore.getState().setCurrentThreadId(undefined)
      return
    }
    if (currentThreadId) {
      sessionStorage.setItem(THREAD_KEY, currentThreadId)
    }
    useAgentRunStore.getState().setCurrentThreadId(currentThreadId)
  }, [currentThreadId, fixedThreadId, guestMode, THREAD_KEY])

  // feedbackAdapter.submit 是同步回调，用 ref 读取避免闭包捕获过期的 currentThreadId
  const currentThreadIdRef = useRef(currentThreadId)
  useEffect(() => {
    currentThreadIdRef.current = currentThreadId
  }, [currentThreadId])

  // run 请求的 threadId 取自 agent.threadId（HttpAgent 默认随机 UUID，runtime 不会按 threadList 同步），
  // 必须与当前服务端会话保持一致，否则每次发送都会被判定会话不存在并新建会话。guest 由 fetchGuestRun 覆盖。
  useEffect(() => {
    if (guestMode) return
    agent.threadId = currentThreadId ?? ""
  }, [agent, currentThreadId, guestMode])

  // 订阅 AG-UI 事件流，把运行状态/工具调用/AAF 专有 CUSTOM 事件写入运行状态 store
  useEffect(() => {
    const run = useAgentRunStore.getState()
    const sub = agent.subscribe({
      onRunStartedEvent: ({ event }) => {
        run.startRun()
        run.setRunId(event.runId)
        // 后端保存首条用户消息时会为未命名会话生成标题，刷新会话列表让标题即时显示
        void queryClient.invalidateQueries({ queryKey: chatKeys.sessions })
      },
      onRunFinishedEvent: () => {
        run.finishRun()
        void queryClient.invalidateQueries({ queryKey: taskKeys.all })
      },
      onRunErrorEvent: ({ event }) => run.errorRun(event.message),
      onToolCallStartEvent: ({ event }) => run.startTool(event.toolCallName),
      onToolCallEndEvent: () => run.endTool(),
      onActivitySnapshotEvent: ({ event }) => {
        if (event.activityType !== "SUBTASK") return
        const content = event.content as Record<string, unknown>
        run.upsertSubTaskActivity({
          subTaskId: event.messageId,
          kind: (content.kind as string) ?? "",
          roleKey: (content.roleKey as string) ?? "",
          status: (content.status as string) ?? ""
        })
      },
      onActivityDeltaEvent: ({ event }) => {
        if (event.activityType !== "SUBTASK") return
        const current = useAgentRunStore.getState().subTaskActivities[event.messageId]
        if (!current) return
        const patched = applyJsonPatch(
          current as unknown as Record<string, unknown>,
          event.patch as JsonPatchOperation[]
        )
        run.upsertSubTaskActivity({
          subTaskId: event.messageId,
          kind: (patched.kind as string) ?? current.kind,
          roleKey: (patched.roleKey as string) ?? current.roleKey,
          status: (patched.status as string) ?? current.status
        })
      },
      onCustomEvent: ({ event }) => {
        // aaf.task.promoted 必须先于 aaf.task. 前缀分支处理，否则会被提前 return
        if (event.name === "aaf.task.promoted") {
          const value = event.value as AafAiTaskEvent | undefined
          const shape = value?.data.shape
          const promotedRoleKey = value?.data.roleKey
          const trigger = value?.data.trigger
          const pendingToolName = value?.data.pendingToolName
          const shapeMessage =
            typeof shape === "string" ? PROMOTION_SHAPE_MESSAGES[shape] : undefined
          // 网关自动升级（轻量态调用需授权工具）使用审批提示文案，模型主动升级保持原文案
          const toolGate = trigger === "TOOL_GATE"
          run.pushEntry({
            type: "TASK_PROMOTED",
            title: "转为任务",
            message: toolGate ? TOOL_GATE_PROMOTION_MESSAGE : (shapeMessage ?? "已转为任务"),
            roleKey: typeof promotedRoleKey === "string" ? promotedRoleKey : undefined,
            trigger: typeof trigger === "string" ? trigger : undefined,
            toolName: toolGate && typeof pendingToolName === "string" ? pendingToolName : undefined,
            timestamp: Date.now()
          })
          void queryClient.invalidateQueries({ queryKey: taskKeys.all })
          return
        }
        if (event.name.startsWith("aaf.task.") || event.name.startsWith("aaf.executor_plan.")) {
          // 步骤计划事件只作失效通知，让 TaskPanel 重新拉取步骤
          void queryClient.invalidateQueries({ queryKey: taskKeys.all })
          return
        }
        if (event.name === "aaf.role.switched") {
          const value = event.value as AafAiTaskEvent | undefined
          const toRoleKey = value?.data.toRoleKey
          const toRoleName = value?.data.toRoleName
          const reason = value?.data.reason
          if (typeof toRoleKey === "string" && typeof toRoleName === "string") {
            run.pushEntry({
              type: "ROLE_SWITCHED",
              title: "切换角色",
              message:
                typeof reason === "string" && reason.length > 0
                  ? `已切换到 ${toRoleName}：${reason}`
                  : `已切换到 ${toRoleName}`,
              roleKey: toRoleKey,
              roleName: toRoleName,
              timestamp: Date.now()
            })
            run.setSelectedRole({
              roleKey: toRoleKey,
              roleName: toRoleName,
              // 由助理在轮内主动切换，不属于调用方指定
              routeConstraint: "ROUTE_AUTO",
              selectedBy: "ROLE_SWITCHED"
            })
            // 后端已把新角色记为会话当前角色，刷新会话列表让工具栏起步角色同步
            void queryClient.invalidateQueries({ queryKey: chatKeys.sessions })
          }
          return
        }
        if (event.name === "aaf.role.resolved") {
          const value = event.value as AafAiTaskEvent | undefined
          const roleKey = value?.data.roleKey
          const roleName = value?.data.roleName
          const routeConstraint = value?.data.routeConstraint
          const selectedBy = value?.data.selectedBy
          if (typeof roleKey === "string" && typeof roleName === "string") {
            // 自主切换后的续接执行以固定路由运行；同一角色时保留"助理切换"来源，避免显示成用户指定
            const previous = useAgentRunStore.getState().selectedRole
            const switched =
              previous?.selectedBy === "ROLE_SWITCHED" && previous.roleKey === roleKey
            run.setSelectedRole({
              roleKey,
              roleName,
              routeConstraint: switched
                ? previous.routeConstraint
                : typeof routeConstraint === "string"
                  ? routeConstraint
                  : "ROUTE_AUTO",
              selectedBy: switched
                ? "ROLE_SWITCHED"
                : typeof selectedBy === "string"
                  ? selectedBy
                  : undefined
            })
          }
          return
        }
        if (event.name === "suggestions") {
          run.setSuggestions(event.value as { prompt: string; label?: string }[])
          return
        }
        if (event.name === "aaf.model.completed") {
          // AAF-114 #11412 诊断入口：CUSTOM 载荷固定包一层 AafAiTaskEvent 信封（见后端
          // PublicEventFallbackConverter.customValue），业务字段在 value.data 里，不在顶层；
          // modelId 是 AAF 内部稳定模型标识，非供应商原始模型名，已由 ExecutionEventPublicMapper 白名单放行
          const value = event.value as AafAiTaskEvent | undefined
          const data = value?.data
          run.updateDiagnostic({
            modelId: typeof data?.modelId === "string" ? data.modelId : undefined,
            inputTokens: typeof data?.inputTokens === "number" ? data.inputTokens : undefined,
            outputTokens: typeof data?.outputTokens === "number" ? data.outputTokens : undefined,
            cachedTokens: typeof data?.cachedTokens === "number" ? data.cachedTokens : undefined,
            durationSeconds:
              typeof data?.durationSeconds === "number" ? data.durationSeconds : undefined
          })
          return
        }
        if (event.name === "ui_block") {
          const value = event.value as Record<string, unknown> | undefined
          if (value?.uiType === "aigc_task") {
            run.pushAigcTask({
              taskId: value.taskId as number,
              mediaType: value.mediaType as "image" | "video" | "music",
              status: (value.status as "PENDING") ?? "PENDING",
              prompt: (value.prompt as string) ?? "",
              message: (value.message as string) ?? "生成中…"
            })
          }
          return
        }
        if (event.name !== "agent-run") return
        const value = event.value as { type?: string; title?: string; message?: string } | undefined
        run.pushEntry({
          type: value?.type ?? "CUSTOM",
          title: value?.title,
          message: value?.message,
          timestamp: Date.now()
        })
      }
    })
    return () => sub.unsubscribe()
  }, [agent, queryClient])

  const onError = useCallback((error: Error) => {
    const message = classifyError(error)
    // 角色未绑定需由页面给出角色库入口，写入运行记录供页面读取；下次 run 开始时自动清空。
    if (isRouteSkillNotAvailableError(error)) {
      useAgentRunStore.getState().pushEntry({
        type: ROUTE_SKILL_NOT_AVAILABLE_ENTRY_TYPE,
        message,
        timestamp: Date.now()
      })
    }
    toast.error(message)
  }, [])

  // AAF-114 官方模式改造：threadList 从"仅 threadId+切换回调"扩展为完整
  // ExternalStoreThreadListAdapter 契约（threads/archivedThreads + rename/archive/unarchive/delete），
  // 交由 ThreadListPrimitive 消费；列表数据源统一由 TanStack Query 管理（useChatSessions），
  // 不再由 SessionPopover 自行维护并行状态。
  const { data: chatSessions, isFetched: chatSessionsFetched } = useChatSessions({
    enabled: !guestMode && !fixedThreadId && isAuthenticated
  })
  const { mutate: createSession, mutateAsync: createSessionAsync } = useCreateSession()
  const renameSessionMutation = useRenameSession()
  const archiveSessionMutation = useArchiveSession()
  const unarchiveSessionMutation = useUnarchiveSession()
  const deleteSessionMutation = useDeleteSession()
  const autoCreateThreadPendingRef = useRef(false)

  // 收到会话不存在时由请求边界调用：清理候选 ID、创建服务端会话，并让同一消息仅重试一次。
  useEffect(() => {
    sessionRecoveryRef.current = async () => {
      autoCreateThreadPendingRef.current = true
      sessionStorage.removeItem(THREAD_KEY)
      setCurrentThreadId(undefined)
      try {
        const session = await createSessionAsync({ type: "ai" })
        sessionStorage.setItem(THREAD_KEY, session.threadId)
        setCurrentThreadId(session.threadId)
        return session.threadId
      } catch (error) {
        autoCreateThreadPendingRef.current = false
        throw error
      }
    }
  }, [createSessionAsync, THREAD_KEY])

  // sessionStorage 只保存候选 threadId；当前用户会话列表是有效性的唯一依据。
  useEffect(() => {
    if (guestMode || fixedThreadId || !isAuthenticated || !chatSessionsFetched) return
    const currentThreadExists = Boolean(
      currentThreadId &&
        chatSessions?.some(
          (session) => session.threadId === currentThreadId && session.type === "ai"
        )
    )
    if (currentThreadExists) {
      autoCreateThreadPendingRef.current = false
      return
    }
    if (autoCreateThreadPendingRef.current) return

    autoCreateThreadPendingRef.current = true
    sessionStorage.removeItem(THREAD_KEY)
    setCurrentThreadId(undefined)
    createSession(
      { type: "ai" },
      {
        onSuccess: (session) => setCurrentThreadId(session.threadId),
        onError: () => {
          autoCreateThreadPendingRef.current = false
          toast.error("创建 AI 会话失败，请重试")
        }
      }
    )
  }, [
    guestMode,
    fixedThreadId,
    isAuthenticated,
    chatSessionsFetched,
    chatSessions,
    currentThreadId,
    createSession,
    THREAD_KEY
  ])

  const regularThreads = useMemo(
    () =>
      (chatSessions ?? [])
        .filter((s) => s.status !== "ARCHIVED")
        .map((s) => ({ status: "regular" as const, id: s.threadId, title: s.title })),
    [chatSessions]
  )
  const archivedThreads = useMemo(
    () =>
      (chatSessions ?? [])
        .filter((s) => s.status === "ARCHIVED")
        .map((s) => ({ status: "archived" as const, id: s.threadId, title: s.title })),
    [chatSessions]
  )

  const authenticatedThreadList: UseAgUiThreadListAdapter = useMemo(
    () => ({
      threadId: currentThreadId,
      threads: regularThreads,
      archivedThreads,
      onSwitchToNewThread: async () => {
        autoCreateThreadPendingRef.current = true
        try {
          const session = await createSessionAsync({ type: "ai" })
          setCurrentThreadId(session.threadId)
          await onNewThread?.()
        } catch (error) {
          autoCreateThreadPendingRef.current = false
          throw error
        }
      },
      onSwitchToThread: async (threadId: string) => {
        // 历史加载成功后再切换，失败时保留原线程。
        const history = await chatApi.getMessages(threadId)
        setCurrentThreadId(threadId)
        return { messages: toThreadMessages(history) }
      },
      onRename: async (threadId, newTitle) => {
        await renameSessionMutation.mutateAsync({ threadId, title: newTitle })
      },
      onArchive: async (threadId) => {
        await archiveSessionMutation.mutateAsync(threadId)
      },
      onUnarchive: async (threadId) => {
        await unarchiveSessionMutation.mutateAsync(threadId)
      },
      onDelete: async (threadId) => {
        await deleteSessionMutation.mutateAsync(threadId)
        if (threadId === currentThreadId) {
          sessionStorage.removeItem(THREAD_KEY)
          setCurrentThreadId(undefined)
        }
      }
    }),
    [
      onNewThread,
      createSessionAsync,
      currentThreadId,
      regularThreads,
      archivedThreads,
      renameSessionMutation,
      archiveSessionMutation,
      unarchiveSessionMutation,
      deleteSessionMutation,
      THREAD_KEY
    ]
  )

  const fixedThreadList: UseAgUiThreadListAdapter = useMemo(
    () => ({
      threadId: fixedThreadId,
      threads: fixedThreadId
        ? [{ status: "regular" as const, id: fixedThreadId, title: "项目 Assistant" }]
        : [],
      archivedThreads: [],
      onSwitchToNewThread: async () => {
        if (!fixedThreadId) throw new Error("项目会话尚未就绪")
        setCurrentThreadId(fixedThreadId)
      },
      onSwitchToThread: async (threadId: string) => {
        if (!fixedThreadId || threadId !== fixedThreadId) {
          throw new Error("只能打开项目绑定的会话")
        }
        const history = await chatApi.getMessages(fixedThreadId)
        setCurrentThreadId(fixedThreadId)
        return { messages: toThreadMessages(history) }
      },
      onRename: async () => {
        throw new Error("项目会话不允许重命名")
      },
      onArchive: async () => {
        throw new Error("项目会话不允许归档")
      },
      onUnarchive: async () => {
        throw new Error("项目会话不允许取消归档")
      },
      onDelete: async () => {
        throw new Error("项目会话不允许删除")
      }
    }),
    [fixedThreadId]
  )

  const guestSession = guestSessionQuery.isFetchedAfterMount ? guestSessionQuery.data : undefined
  const guestThreadId = guestSession?.threadId
  const guestThreads = useMemo(
    () =>
      guestThreadId ? [{ status: "regular" as const, id: guestThreadId, title: "AI 客服" }] : [],
    [guestThreadId]
  )
  const guestThreadList: UseAgUiThreadListAdapter = useMemo(
    () => ({
      threadId: currentThreadId,
      threads: guestThreads,
      archivedThreads: [],
      onSwitchToNewThread: async () => {
        if (guestThreadId) {
          setCurrentThreadId(guestThreadId)
        }
      },
      onSwitchToThread: async (threadId: string) => {
        if (!guestSession || threadId !== guestSession.threadId) {
          throw new Error("匿名客服会话尚未就绪")
        }
        // assistant-ui 要求先更新选中线程，再异步加载该线程历史。
        setCurrentThreadId(threadId)
        const history = await getGuestMessages(guestSession)
        return { messages: toThreadMessages(history) }
      },
      onRename: async () => {},
      onArchive: async () => {},
      onUnarchive: async () => {},
      onDelete: async () => {}
    }),
    [currentThreadId, guestSession, guestThreadId, guestThreads]
  )

  const threadList = guestMode
    ? guestThreadList
    : fixedThreadId
      ? fixedThreadList
      : authenticatedThreadList

  const voiceAdapter = useMemo(
    () => new OmniVoiceAdapter({ getToken: () => useAuthStore.getState().accessToken }),
    []
  )

  const attachmentAdapter = useMemo(
    () =>
      new CompositeAttachmentAdapter([
        new OssImageAttachmentAdapter(),
        new OssDocumentAttachmentAdapter(),
        new LimitedTextAttachmentAdapter()
      ]),
    []
  )

  const feedbackAdapter = useMemo<FeedbackAdapter>(
    () => ({
      submit: ({ message, type }) => {
        const threadId = currentThreadIdRef.current
        if (!threadId) return
        const { modelId, runId } = useAgentRunStore.getState().diagnostic
        chatApi
          .submitMessageFeedback(threadId, message.id, { type, model: modelId, runId })
          .catch(() => toast.error("反馈提交失败，请重试"))
      }
    }),
    []
  )

  // guest 仅暴露公开客服 threadList，避免触发要求登录的反馈、语音和上传链路。
  const adapters = guestMode
    ? { threadList }
    : {
        threadList,
        voice: voiceAdapter,
        attachments: attachmentAdapter,
        feedback: feedbackAdapter
      }

  const runtime = useAgUiRuntime({
    agent,
    onError,
    showThinking,
    adapters
  })

  const auiConfig = AuiConfig(
    guestMode ? {} : { tools: Tools({ toolkit: buildChatterToolkit(toolkit) }) }
  )

  // 初始线程恢复：guest 等待 session；项目模式只接受固定 thread；普通登录线程校验会话列表所有权。
  const switchedRef = useRef(false)
  const [initialThreadReady, setInitialThreadReady] = useState(!guestMode && !fixedThreadId)
  const [initialThreadError, setInitialThreadError] = useState(false)
  const initialThreadIdToSwitch = guestMode ? guestThreadId : (fixedThreadId ?? currentThreadId)
  const initialThreadOwned = guestMode
    ? Boolean(guestSession && guestThreadId === guestSession.threadId)
    : fixedThreadId
      ? currentThreadId === fixedThreadId
      : Boolean(
          isAuthenticated &&
            chatSessionsFetched &&
            currentThreadId &&
            chatSessions?.some(
              (session) => session.threadId === currentThreadId && session.type === "ai"
            )
        )
  useEffect(() => {
    if (!initialThreadIdToSwitch || !initialThreadOwned || switchedRef.current) return
    switchedRef.current = true
    setInitialThreadError(false)
    void runtime.threads
      .switchToThread(initialThreadIdToSwitch)
      .then(() => setInitialThreadReady(true))
      .catch((error: unknown) => {
        switchedRef.current = false
        setInitialThreadError(true)
        onError(error instanceof Error ? error : new Error("客服历史加载失败"))
      })
  }, [initialThreadIdToSwitch, initialThreadOwned, onError, runtime.threads])

  return (
    <AssistantRuntimeProvider runtime={runtime} config={auiConfig}>
      {!guestMode && <VoiceCleanup />}
      {(guestMode || fixedThreadId) && (!initialThreadIdToSwitch || !initialThreadReady) ? (
        <div className="flex h-full items-center justify-center text-muted-foreground text-sm">
          {guestSessionQuery.isError || initialThreadError
            ? fixedThreadId
              ? "加载项目会话失败，请稍后重试"
              : "连接客服失败，请稍后重试"
            : fixedThreadId
              ? "正在加载项目会话…"
              : "正在连接客服…"}
        </div>
      ) : (
        children
      )}
    </AssistantRuntimeProvider>
  )
}

/** 卸载时断开语音，防止切换页面后 WebSocket 残留 */
function VoiceCleanup() {
  const { disconnect } = useVoiceControls()
  useEffect(
    () => () => {
      disconnect()
    },
    [disconnect]
  )
  return null
}

/**
 * 后端 `AssistantErrorCode.EXECUTION_ROUTE_SKILL_NOT_AVAILABLE`（7_003_014）：
 * 页面指定的技能在当前助理中没有可用角色（通常是角色已在角色库解绑），在 SSE 开始前以 HTTP 错误返回。
 */
export const EXECUTION_ROUTE_SKILL_NOT_AVAILABLE_CODE = 7_003_014

/** 角色未绑定时写入运行记录的条目类型，页面据此显示角色库入口。 */
export const ROUTE_SKILL_NOT_AVAILABLE_ENTRY_TYPE = "ROUTE_SKILL_NOT_AVAILABLE"

/**
 * 判断是否为技能对应角色不可用的错误。
 * HttpAgent 的 HTTP 错误把响应体放在 `payload`，同时以 `HTTP {status}: {body}` 形式写入 message。
 */
export function isRouteSkillNotAvailableError(error: Error): boolean {
  const payload: unknown = (error as Error & { payload?: unknown }).payload
  if (isObject(payload) && payload.code === EXECUTION_ROUTE_SKILL_NOT_AVAILABLE_CODE) return true
  return new RegExp(`"code"\\s*:\\s*${EXECUTION_ROUTE_SKILL_NOT_AVAILABLE_CODE}\\b`).test(
    error.message
  )
}

/** 根据错误信息分类，返回用户友好的提示 */
export function classifyError(error: Error): string {
  if (isRouteSkillNotAvailableError(error)) {
    return "当前页面所需的角色未绑定到你的助理，请到角色库绑定后重试"
  }
  const msg = error.message.toLowerCase()
  if (msg.includes("401") || msg.includes("unauthorized") || msg.includes("未授权")) {
    return "客服会话已失效，请刷新后重试"
  }
  if (msg.includes("network") || msg.includes("fetch") || msg.includes("failed to fetch")) {
    return "网络连接异常，请检查网络后重试"
  }
  if (msg.includes("quota") || msg.includes("429") || msg.includes("rate limit")) {
    return "请求配额超限，请稍后再试"
  }
  if (msg.includes("model") || msg.includes("500") || msg.includes("internal")) {
    return "模型服务异常，请稍后再试"
  }
  return "对话出现错误，请重试"
}
