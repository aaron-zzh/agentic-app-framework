/**
 * 把任务事件整理成时间线：合并同一授权请求的多条记录，隐藏仅用于通知的状态事件
 * @author AaronZZH & Kiro
 */

import type {
  MergePayload,
  PermissionPayload,
  TaskEvent,
  ToolCallPayload,
  VerifyPayload
} from "@/lib/api/rest/auto-dev/types"

export type TimelineItem =
  | { type: "message"; seq: number; role: "user" | "agent"; text: string }
  | { type: "thought"; seq: number; text: string }
  | { type: "tool"; seq: number; payload: ToolCallPayload }
  | { type: "permission"; seq: number; payload: PermissionPayload }
  | { type: "turn"; seq: number; stopReason: string }
  | { type: "verify"; seq: number; payload: VerifyPayload }
  | { type: "merge"; seq: number; payload: MergePayload }
  | { type: "status"; seq: number; status: string; reason: string | null }

/**
 * 事件按序号排列后转成时间线条目。
 *
 * 同一授权请求（permissionId 相同）的请求与决定两条事件合成一项，位置在第一次出现处，内容取最新。
 */
export function buildTimeline(events: readonly TaskEvent[]): TimelineItem[] {
  const items: TimelineItem[] = []
  const permissionAt = new Map<number, number>()
  for (const event of events) {
    switch (event.kind) {
      case "USER_MESSAGE":
        items.push({ type: "message", seq: event.seq, role: "user", text: event.payload.text })
        break
      case "AGENT_MESSAGE":
        items.push({ type: "message", seq: event.seq, role: "agent", text: event.payload.text })
        break
      case "AGENT_THOUGHT":
        items.push({ type: "thought", seq: event.seq, text: event.payload.text })
        break
      case "TOOL_CALL":
        items.push({ type: "tool", seq: event.seq, payload: event.payload })
        break
      case "PERMISSION": {
        const index = permissionAt.get(event.payload.permissionId)
        if (index === undefined) {
          permissionAt.set(event.payload.permissionId, items.length)
          items.push({ type: "permission", seq: event.seq, payload: event.payload })
        } else {
          items[index] = { type: "permission", seq: items[index].seq, payload: event.payload }
        }
        break
      }
      case "TURN_END":
        items.push({ type: "turn", seq: event.seq, stopReason: event.payload.stopReason })
        break
      case "VERIFY":
        items.push({ type: "verify", seq: event.seq, payload: event.payload })
        break
      case "MERGE":
        items.push({ type: "merge", seq: event.seq, payload: event.payload })
        break
      case "STATUS":
        // 带 toolCallId 的只是通知工具调用行有更新，内容已在对应的工具调用里
        if (!event.payload.toolCallId) {
          items.push({
            type: "status",
            seq: event.seq,
            status: event.payload.status,
            reason: event.payload.reason ?? null
          })
        }
        break
    }
  }
  return items
}

/** 仍在等人决定的授权请求 */
export function pendingPermissions(items: readonly TimelineItem[]): PermissionPayload[] {
  return items.flatMap((item) =>
    item.type === "permission" && item.payload.decision === "PENDING" ? [item.payload] : []
  )
}

/** 合并一条实时事件：序号已存在则替换，否则按序号插入 */
export function mergeEvent(events: readonly TaskEvent[], incoming: TaskEvent): TaskEvent[] {
  const index = events.findIndex((event) => event.seq === incoming.seq)
  if (index >= 0) {
    const next = [...events]
    next[index] = incoming
    return next
  }
  return [...events, incoming].sort((a, b) => a.seq - b.seq)
}
