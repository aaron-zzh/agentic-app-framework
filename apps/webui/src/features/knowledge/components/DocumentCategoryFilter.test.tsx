/**
 * 文档类别筛选单元测试（AAF-131 #13104）
 * @author AaronZZH & Kiro
 */

import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { DocumentCategoryFilter, toDocumentListParams } from "./DocumentCategoryFilter"

describe("toDocumentListParams", () => {
  it("Given 类别 When 转换 Then 全部不传 fileCategory，其余按类别传", () => {
    expect(toDocumentListParams("ALL")).toEqual({})
    expect(toDocumentListParams("DOCUMENT")).toEqual({ fileCategory: "DOCUMENT" })
    expect(toDocumentListParams("MODEL_3D")).toEqual({ fileCategory: "MODEL_3D" })
  })
})

describe("DocumentCategoryFilter", () => {
  it("Given 当前为全部 When 选择 3D 资产 Then 回调 MODEL_3D", () => {
    const onChange = vi.fn()
    render(<DocumentCategoryFilter value="ALL" onChange={onChange} />)

    fireEvent.click(screen.getByRole("button", { name: "3D 资产" }))

    expect(onChange).toHaveBeenCalledWith("MODEL_3D")
  })

  it("Given 当前为文档 When 再次点击文档 Then 不取消选中", () => {
    const onChange = vi.fn()
    render(<DocumentCategoryFilter value="DOCUMENT" onChange={onChange} />)

    fireEvent.click(screen.getByRole("button", { name: "文档" }))

    expect(onChange).not.toHaveBeenCalled()
  })
})
