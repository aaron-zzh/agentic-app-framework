import { describe, expect, it } from "vitest"
import { currentMonitorTab } from "./editing-session-store"

describe("监控区当前页签", () => {
  it("Given 浏览模式未选过页签 When 取当前页签 Then 为任务，协作不作默认", () => {
    expect(currentMonitorTab(["collab", "tasks"], undefined)).toBe("tasks")
  })

  it("Given 选过协作 When 协作可用 Then 为协作", () => {
    expect(currentMonitorTab(["collab", "tasks"], "collab")).toBe("collab")
  })

  it("Given 选过的页签在当前模式不可用 When 取当前页签 Then 回到第一个工作页签", () => {
    expect(currentMonitorTab(["cut", "review", "tasks"], "collab")).toBe("cut")
    expect(currentMonitorTab(["tasks"], "review")).toBe("tasks")
  })
})
