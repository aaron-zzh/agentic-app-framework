/**
 * useModelBlobUrl 单元测试（AAF-131 #13103）：blob → objectURL，切换与卸载时清缓存并 revoke。
 * @author AaronZZH & Kiro
 */

import { renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const drei = vi.hoisted(() => ({ clear: vi.fn() }))

vi.mock("@react-three/drei", () => ({ useGLTF: { clear: drei.clear } }))

import { useModelBlobUrl } from "./use-model-blob-url"

let counter = 0
const createObjectURL = vi.fn(() => {
  counter += 1
  return `blob:model-${counter}`
})
const revokeObjectURL = vi.fn()
const originalCreate = URL.createObjectURL
const originalRevoke = URL.revokeObjectURL

beforeEach(() => {
  counter = 0
  createObjectURL.mockClear()
  revokeObjectURL.mockClear()
  drei.clear.mockClear()
  URL.createObjectURL = createObjectURL
  URL.revokeObjectURL = revokeObjectURL
})

afterEach(() => {
  URL.createObjectURL = originalCreate
  URL.revokeObjectURL = originalRevoke
})

describe("useModelBlobUrl", () => {
  it("Given 尚无 blob When 渲染 Then 返回 null 且不创建 URL", () => {
    const { result } = renderHook(() => useModelBlobUrl(undefined))

    expect(result.current).toBeNull()
    expect(createObjectURL).not.toHaveBeenCalled()
  })

  it("Given blob When 渲染 Then 返回 objectURL；卸载 Then 清除加载缓存并 revoke", () => {
    const blob = new Blob(["glTF"])
    const { result, unmount } = renderHook(() => useModelBlobUrl(blob))

    expect(result.current).toBe("blob:model-1")

    unmount()

    expect(drei.clear).toHaveBeenCalledWith("blob:model-1")
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:model-1")
  })

  it("Given blob 切换 When 重新渲染 Then 释放旧 URL 并返回新 URL", () => {
    const first = new Blob(["a"])
    const second = new Blob(["b"])
    const { result, rerender, unmount } = renderHook(({ blob }) => useModelBlobUrl(blob), {
      initialProps: { blob: first }
    })

    rerender({ blob: second })

    expect(revokeObjectURL).toHaveBeenCalledWith("blob:model-1")
    expect(drei.clear).toHaveBeenCalledWith("blob:model-1")
    expect(result.current).toBe("blob:model-2")
    unmount()
  })
})
