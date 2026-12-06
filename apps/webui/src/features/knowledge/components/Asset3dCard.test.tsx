/**
 * 3D 资产卡片单元测试（AAF-131 #13104）
 * @author AaronZZH & Kiro
 */

import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import type { KnowledgeDocument } from "@/lib/types/knowledge"
import { UNSUPPORTED_PARSE_ERROR } from "../document-status"
import { Asset3dCard } from "./Asset3dCard"

const DOCUMENT: KnowledgeDocument = {
  id: 41,
  stableId: "00000000-0000-0000-0000-000000000041",
  knowledgeBaseId: 12,
  sourceDocumentId: null,
  sourceDocumentVersionId: null,
  uploadedBy: 7,
  sourceType: "FILE",
  sourceKey: "RobotExpressive.glb",
  sourceUri: null,
  activeRunId: null,
  title: "RobotExpressive.glb",
  summary: null,
  fileType: "glb",
  fileSize: 464_000,
  contentHash: null,
  status: 3,
  errorMessage: UNSUPPORTED_PARSE_ERROR,
  chunkCount: 0,
  createTime: "2026-12-05T10:00:00",
  updateTime: "2026-12-05T10:00:00"
}

describe("Asset3dCard", () => {
  it("Given 一期上传的 GLB When 渲染 Then 显示名称、格式与解析待上线", () => {
    render(<Asset3dCard document={DOCUMENT} onOpen={vi.fn()} />)

    expect(screen.getByText("RobotExpressive.glb")).toBeInTheDocument()
    expect(screen.getByText("GLB")).toBeInTheDocument()
    expect(screen.getByText("解析待上线")).toBeInTheDocument()
    expect(screen.queryByText("失败")).not.toBeInTheDocument()
  })

  it("Given 其他原因失败 When 渲染 Then 显示失败", () => {
    render(
      <Asset3dCard document={{ ...DOCUMENT, errorMessage: "存储读取失败" }} onOpen={vi.fn()} />
    )

    expect(screen.getByText("失败")).toBeInTheDocument()
  })

  it("Given 点击名称 When 触发 Then 打开预览", () => {
    const onOpen = vi.fn()
    render(<Asset3dCard document={DOCUMENT} onOpen={onOpen} action={<span>操作区</span>} />)

    fireEvent.click(screen.getByRole("button", { name: "预览 RobotExpressive.glb" }))

    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(screen.getByText("操作区")).toBeInTheDocument()
  })
})
