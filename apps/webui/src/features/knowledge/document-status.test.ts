/**
 * 文档类别与"解析待上线"状态判定单元测试（AAF-131 #13104）
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import {
  documentStatusDisplay,
  isModel3dDocument,
  isParsePending,
  UNSUPPORTED_PARSE_ERROR
} from "./document-status"

describe("isModel3dDocument", () => {
  it("Given glb/gltf（大小写不敏感） When 判定 Then 为 3D 资产；其他或空类型 Then 不是", () => {
    expect(isModel3dDocument({ fileType: "glb" })).toBe(true)
    expect(isModel3dDocument({ fileType: "GLTF" })).toBe(true)
    expect(isModel3dDocument({ fileType: "pdf" })).toBe(false)
    expect(isModel3dDocument({ fileType: null })).toBe(false)
  })
})

describe("isParsePending", () => {
  it("Given 3D 资产失败且原因为暂不支持解析 When 判定 Then 解析待上线", () => {
    expect(
      isParsePending({ fileType: "glb", status: 3, errorMessage: UNSUPPORTED_PARSE_ERROR })
    ).toBe(true)
  })

  it("Given 3D 资产因其他原因失败 When 判定 Then 普通失败", () => {
    expect(isParsePending({ fileType: "glb", status: 3, errorMessage: "存储读取失败" })).toBe(false)
  })

  it("Given 非 3D 文档同样原因失败 When 判定 Then 普通失败", () => {
    expect(
      isParsePending({ fileType: "pdf", status: 3, errorMessage: UNSUPPORTED_PARSE_ERROR })
    ).toBe(false)
  })

  it("Given 3D 资产未失败 When 判定 Then 不是解析待上线", () => {
    expect(
      isParsePending({ fileType: "glb", status: 1, errorMessage: UNSUPPORTED_PARSE_ERROR })
    ).toBe(false)
  })
})

describe("documentStatusDisplay", () => {
  it("Given 解析待上线与普通失败 When 取展示 Then 标签区分", () => {
    expect(
      documentStatusDisplay({ fileType: "gltf", status: 3, errorMessage: UNSUPPORTED_PARSE_ERROR })
        .label
    ).toBe("解析待上线")
    expect(documentStatusDisplay({ fileType: "gltf", status: 3, errorMessage: null }).label).toBe(
      "失败"
    )
    expect(documentStatusDisplay({ fileType: "md", status: 2, errorMessage: null }).label).toBe(
      "已完成"
    )
  })
})
