/**
 * 协作连接：每个标签页一条 WS 连接，每个画板按打开的文档订阅一个通道；
 * 多个画板打开同一份文档时共用通道，最后一个退订才真正关闭通道。
 * 当前为占位实现：只管理通道订阅计数，不连后端，连接状态保持「未连接」。
 * 协同算法沿用文档引擎的 Yjs 方案，端点与鉴权待技术设计确定。
 *
 * @author AaronZZH & Kiro
 */

export type CollabStatus = "idle" | "connecting" | "connected" | "disconnected"

export interface CollabChannelState {
  docUid: string
  /** 订阅该通道的画板数 */
  subscribers: number
  status: CollabStatus
}

export interface CollabClient {
  /** 画板订阅文档通道，返回退订函数 */
  subscribe(docUid: string): () => void
  getChannel(docUid: string): CollabChannelState | undefined
  /** 通道变化时通知，供 useSyncExternalStore 使用 */
  onChange(listener: () => void): () => void
}

export function createPlaceholderCollabClient(): CollabClient {
  const channels = new Map<string, CollabChannelState>()
  const listeners = new Set<() => void>()
  const emit = () => {
    for (const listener of listeners) listener()
  }

  return {
    subscribe(docUid) {
      const current = channels.get(docUid)
      // 每次变化替换为新对象，useSyncExternalStore 依赖引用比较
      channels.set(docUid, {
        docUid,
        subscribers: (current?.subscribers ?? 0) + 1,
        status: current?.status ?? "idle"
      })
      emit()
      return () => {
        const channel = channels.get(docUid)
        if (!channel) return
        if (channel.subscribers <= 1) channels.delete(docUid)
        else channels.set(docUid, { ...channel, subscribers: channel.subscribers - 1 })
        emit()
      }
    },
    getChannel(docUid) {
      return channels.get(docUid)
    },
    onChange(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}
