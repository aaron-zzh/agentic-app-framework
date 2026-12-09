/**
 * 文档类别与处理状态展示单元测试（AAF-131 #13104）
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import { documentStatusDisplay, isModel3dDocument } from "./document-status"

describe("isModel3dDocument", () => {
  it("Given glb/gltf（大小写不敏感） When 判定 Then 为 3D 资产；其他或空类型 Then 不是", () => {
    expect(isModel3dDocument({ fileType: "glb" })).toBe(true)
    expect(isModel3dDocument({ fileType: "GLTF" })).toBe(true)
    expect(isModel3dDocument({ fileType: "pdf" })).toBe(false)
    expect(isModel3dDocument({ fileType: null })).toBe(false)
  })
})

describe("documentStatusDisplay", () => {
  it("Given 各处理状态 When 取展示 Then 返回对应标签", () => {
    expect(documentStatusDisplay({ status: 3 }).label).toBe("失败")
    expect(documentStatusDisplay({ status: 2 }).label).toBe("已完成")
  })
})
