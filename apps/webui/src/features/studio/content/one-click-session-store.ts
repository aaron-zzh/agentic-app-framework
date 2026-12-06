/**
 * 一键生成推进会话：按项目隔离持久化，只存 UI 会话事实（是否开启、已尝试键），不复制任何服务端数据。
 *
 * @example
 * const active = useOneClickSession(projectId, (state) => state.active)
 * const start = useOneClickSession(projectId, (state) => state.start)
 * @author AaronZZH & Kiro
 */

import { create, type StoreApi, type UseBoundStore } from "zustand"
import { persist } from "zustand/middleware"

export interface OneClickSessionState {
  active: boolean
  attemptedKeys: string[]
  start: () => void
  stop: () => void
  recordAttempts: (keys: string[]) => void
  clearAttempts: (keys: string[]) => void
}

type OneClickSessionStore = UseBoundStore<StoreApi<OneClickSessionState>>

/** 每个项目最多保留的尝试键数量；超出时丢弃最早的记录。 */
export const ONE_CLICK_ATTEMPT_LIMIT = 50
/** 内存中同时保留的项目 store 数量。 */
export const ONE_CLICK_SESSION_STORE_LIMIT = 8

const stores = new Map<number, OneClickSessionStore>()

function createSessionStore(projectId: number): OneClickSessionStore {
  return create<OneClickSessionState>()(
    persist(
      (set) => ({
        active: false,
        attemptedKeys: [],
        start: () => set({ active: true }),
        stop: () => set({ active: false }),
        recordAttempts: (keys) =>
          set((state) => {
            const merged = [...state.attemptedKeys.filter((key) => !keys.includes(key)), ...keys]
            return { attemptedKeys: merged.slice(-ONE_CLICK_ATTEMPT_LIMIT) }
          }),
        clearAttempts: (keys) =>
          set((state) => ({
            attemptedKeys: state.attemptedKeys.filter((key) => !keys.includes(key))
          }))
      }),
      {
        name: `aaf.studio.one-click.${projectId}`,
        version: 1,
        partialize: ({ active, attemptedKeys }) => ({ active, attemptedKeys })
      }
    )
  )
}

function getSessionStore(projectId: number): OneClickSessionStore {
  const existing = stores.get(projectId)
  if (existing) {
    stores.delete(projectId)
    stores.set(projectId, existing)
    return existing
  }
  while (stores.size >= ONE_CLICK_SESSION_STORE_LIMIT) {
    const oldestProjectId = stores.keys().next().value
    if (oldestProjectId === undefined) break
    stores.delete(oldestProjectId)
  }
  const store = createSessionStore(projectId)
  stores.set(projectId, store)
  return store
}

/** 非 React 场景（测试、事件回调）读取项目会话 store。 */
export function getOneClickSessionStore(projectId: number): OneClickSessionStore {
  return getSessionStore(projectId)
}

export function useOneClickSession<T>(
  projectId: number,
  selector: (state: OneClickSessionState) => T
): T {
  return getSessionStore(projectId)(selector)
}
