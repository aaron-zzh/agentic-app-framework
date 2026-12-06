/**
 * AG-UI runtime 错误分类单元测试（AAF-130 #13010）
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import {
  classifyError,
  EXECUTION_ROUTE_SKILL_NOT_AVAILABLE_CODE,
  isRouteSkillNotAvailableError
} from "./ag-ui-runtime"

/** 构造与 @ag-ui/client runHttpRequest 相同形态的 HTTP 错误。 */
function httpError(status: number, payload: unknown): Error {
  const error = new Error(`HTTP ${status}: ${JSON.stringify(payload)}`) as Error & {
    status: number
    payload: unknown
  }
  error.status = status
  error.payload = payload
  return error
}

describe("classifyError 角色未绑定映射", () => {
  it("Given 响应体 code 为 7003014 When 分类 Then 提示角色未绑定", () => {
    const error = httpError(400, {
      code: EXECUTION_ROUTE_SKILL_NOT_AVAILABLE_CODE,
      message: "ROUTE_FIXED 只能引用当前 Scope 的 ON_DEMAND Skill"
    })

    expect(isRouteSkillNotAvailableError(error)).toBe(true)
    expect(classifyError(error)).toContain("角色未绑定")
  })

  it("Given 只有 message 携带响应体 When 判断 Then 同样识别", () => {
    const error = new Error('HTTP 400: {"code":7003014,"message":"x"}')

    expect(isRouteSkillNotAvailableError(error)).toBe(true)
  })

  it("Given 其他错误码 When 分类 Then 保持原有分类", () => {
    const error = httpError(400, { code: 7003069, message: "显式 Skill 同时属于多个非默认 Role" })

    expect(isRouteSkillNotAvailableError(error)).toBe(false)
    expect(classifyError(error)).toBe("对话出现错误，请重试")
    expect(classifyError(new Error("HTTP 401: unauthorized"))).toBe("客服会话已失效，请刷新后重试")
  })
})
