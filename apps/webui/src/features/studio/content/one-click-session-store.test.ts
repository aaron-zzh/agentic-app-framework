/**
 * 一键生成会话 store 的单元测试：按项目隔离、尝试键上限与清除。
 * @author AaronZZH & Kiro
 */

import { beforeEach, describe, expect, it } from "vitest"
import { getOneClickSessionStore, ONE_CLICK_ATTEMPT_LIMIT } from "./one-click-session-store"

describe("one-click-session-store", () => {
  beforeEach(() => {
    localStorage.clear()
    for (const projectId of [101, 102]) {
      const state = getOneClickSessionStore(projectId).getState()
      state.stop()
      state.clearAttempts(state.attemptedKeys)
    }
  })

  it("Given 两个项目 When 开启其中一个 Then 会话与尝试键互不影响", () => {
    const left = getOneClickSessionStore(101)
    const right = getOneClickSessionStore(102)
    left.getState().start()
    left.getState().recordAttempts(["1:"])
    expect(left.getState().active).toBe(true)
    expect(right.getState().active).toBe(false)
    expect(right.getState().attemptedKeys).toEqual([])
  })

  it("Given 超过上限的尝试键 When 记录 Then 只保留最近的记录且不重复", () => {
    const store = getOneClickSessionStore(101)
    const keys = Array.from({ length: ONE_CLICK_ATTEMPT_LIMIT + 5 }, (_, index) => `${index}:`)
    store.getState().recordAttempts(keys)
    store.getState().recordAttempts(["60:", "54:"])
    const attempted = store.getState().attemptedKeys
    expect(attempted).toHaveLength(ONE_CLICK_ATTEMPT_LIMIT)
    expect(attempted.at(-1)).toBe("54:")
    expect(attempted.filter((key) => key === "54:")).toHaveLength(1)
    expect(attempted).not.toContain("0:")
  })

  it("Given 已记录尝试 When 清除部分并停止 Then 仅移除指定键且会话关闭", () => {
    const store = getOneClickSessionStore(101)
    store.getState().start()
    store.getState().recordAttempts(["1:", "2:3"])
    store.getState().clearAttempts(["1:"])
    store.getState().stop()
    expect(store.getState().attemptedKeys).toEqual(["2:3"])
    expect(store.getState().active).toBe(false)
  })

  it("Given 会话开启 When 读取持久化 Then 只保存会话事实", () => {
    getOneClickSessionStore(102).getState().start()
    const persisted = JSON.parse(localStorage.getItem("aaf.studio.one-click.102") ?? "{}")
    expect(persisted.state).toEqual({ active: true, attemptedKeys: [] })
  })
})
