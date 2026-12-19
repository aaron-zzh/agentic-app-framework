/**
 * 本地自动化开发的接口类型（对接 /api/autodev 的项目、任务、事件）
 * @author AaronZZH & Kiro
 */

export type TaskStatus =
  | "DRAFT"
  | "READY"
  | "RUNNING"
  | "WAITING_INPUT"
  | "VERIFYING"
  | "IN_REVIEW"
  | "MERGED"
  | "FAILED"
  | "INTERRUPTED"
  | "CANCELLED"

export type TaskKind = "PLAN" | "CONTRACT" | "BACKEND" | "FRONTEND" | "DOC" | "OTHER"

export type TaskOrigin = "MANUAL" | "ASSISTANT" | "FEEDBACK"

/** 开发项目：本机上的一个代码目录 */
export interface DevProject {
  id: number
  name: string
  rootPath: string
  defaultBranch: string
  integrationBranch: string
  verifyCommands: string[]
  exclusiveFiles: string[]
  maxConcurrency: number
  autoStart: boolean
  createdAt: string
  updatedAt: string
  version: number
}

export interface ProjectCreateInput {
  name: string
  rootPath: string
  defaultBranch?: string
  integrationBranch?: string
  verifyCommands?: string[]
  exclusiveFiles?: string[]
  maxConcurrency?: number
  autoStart?: boolean
}

/** 开发任务；dependsOn 里的任务都合并后本任务才会启动 */
export interface DevTask {
  id: number
  projectId: number
  seq: number
  title: string
  description: string
  acceptance: string
  kind: TaskKind
  writeScope: string[]
  status: TaskStatus
  statusReason: string | null
  originType: TaskOrigin
  originRef: string | null
  refs: string[]
  baseCommit: string | null
  branch: string | null
  worktreePath: string | null
  resultSummary: string | null
  dependsOn: number[]
  createdAt: string
  updatedAt: string
  version: number
}

export interface TaskSaveInput {
  title: string
  description?: string
  acceptance?: string
  kind?: TaskKind
  writeScope?: string[]
  refs?: string[]
  dependsOn?: number[]
}

export interface PlanInput {
  title: string
  requirement: string
}

/** 授权请求的一个选项，只有一次性的允许与拒绝可以选择 */
export interface PermissionOption {
  optionId: string
  name: string
  kind: string
}

export type PermissionDecision = "PENDING" | "ALLOWED" | "DENIED"

export interface TextPayload {
  text: string
}

export interface ToolCallPayload {
  toolCallId: string
  title?: string
  kind?: string
  status?: string
  input?: unknown
  output?: unknown
}

export interface PermissionPayload {
  permissionId: number
  askId: string
  kind: string
  title: string | null
  resource: string | null
  decision: PermissionDecision
  decidedBy: string | null
  reason: string | null
  files?: string[]
  options: PermissionOption[]
}

export interface TurnEndPayload {
  stopReason: string
  metering?: unknown
}

export interface VerifyStep {
  command: string
  exitCode: number
  timedOut: boolean
  durationMillis: number
  output: string
}

export interface VerifyPayload {
  passed: boolean
  steps: VerifyStep[]
}

export interface MergePayload {
  merged: boolean
  commit: string | null
  conflictFiles: string[]
}

/** 任务状态变化；带 toolCallId 的是工具调用行更新的通知 */
export interface StatusPayload {
  status: string
  reason?: string | null
  toolCallId?: string
}

interface EventBase {
  seq: number
  sessionId: number | null
  toolCallId: string | null
  createdAt: string
  updatedAt: string
}

/** 任务事件，按 kind 区分内容。工具调用行更新时 seq 不变，updatedAt 会变 */
export type TaskEvent = EventBase &
  (
    | { kind: "USER_MESSAGE" | "AGENT_MESSAGE" | "AGENT_THOUGHT"; payload: TextPayload }
    | { kind: "TOOL_CALL"; payload: ToolCallPayload }
    | { kind: "PERMISSION"; payload: PermissionPayload }
    | { kind: "TURN_END"; payload: TurnEndPayload }
    | { kind: "VERIFY"; payload: VerifyPayload }
    | { kind: "MERGE"; payload: MergePayload }
    | { kind: "STATUS"; payload: StatusPayload }
  )

export type TaskEventKind = TaskEvent["kind"]

/** SSE 里会出现的事件名，和后端 EventKind 一一对应 */
export const TASK_EVENT_KINDS: readonly TaskEventKind[] = [
  "USER_MESSAGE",
  "AGENT_MESSAGE",
  "AGENT_THOUGHT",
  "TOOL_CALL",
  "PERMISSION",
  "TURN_END",
  "VERIFY",
  "MERGE",
  "STATUS"
]

/** 项目流推送的任务变化通知 */
export interface ProjectStreamTaskNotice {
  taskId: number
  seq: number
  kind: TaskEventKind
  pendingPermissions: number
}
