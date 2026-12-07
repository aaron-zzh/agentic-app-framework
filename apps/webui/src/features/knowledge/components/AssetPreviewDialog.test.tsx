/**
 * 3D 资产预览对话框单元测试（AAF-131 #13105）：列表取自已加载模型、点选部件显示材质。
 *
 * ModelViewer 依赖 WebGL，替换为在挂载时回调 onLoad 并提供点选入口的替身。
 * @author AaronZZH & Kiro
 */

import { fireEvent, render, screen } from "@testing-library/react"
import { useEffect } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { ModelViewerProps } from "@/features/scene3d/viewer/ModelViewer"
import type { ModelInfo } from "@/features/scene3d/viewer/model-binding"
import type { KnowledgeDocument } from "@/lib/types/knowledge"

const mocks = vi.hoisted(() => ({
  viewerProps: null as unknown,
  content: { data: undefined as Blob | undefined, isError: false },
  contentArgs: [] as unknown[]
}))

const MODEL_INFO: ModelInfo = {
  parts: [
    { key: "Hand.R", name: "Hand.R", materials: ["Main", "Grey"] },
    { key: "Head", name: "Head", materials: ["Main"] }
  ],
  animations: ["Idle", "Wave"],
  expressions: ["Angry", "Surprised"]
}

vi.mock("@/features/scene3d/viewer/ModelViewer", () => ({
  ModelViewer: (props: ModelViewerProps) => {
    mocks.viewerProps = props
    const { onLoad } = props
    useEffect(() => {
      onLoad?.(MODEL_INFO)
    }, [onLoad])
    return (
      <button type="button" onClick={() => props.onSelect?.("Hand.R")}>
        画布点选 Hand.R
      </button>
    )
  }
}))

vi.mock("@/features/scene3d/viewer/use-model-blob-url", () => ({
  useModelBlobUrl: (blob: Blob | undefined) => (blob ? "blob:model" : null)
}))

vi.mock("@/lib/api/rest/knowledge/knowledge", () => ({
  useKnowledgeDocumentContent: (...args: unknown[]) => {
    mocks.contentArgs = args
    return mocks.content
  }
}))

import { AssetPreviewDialog } from "./AssetPreviewDialog"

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
  errorMessage: "暂不支持解析该文件类型",
  chunkCount: 0,
  assetProfile: null,
  createTime: "2026-12-05T10:00:00",
  updateTime: "2026-12-05T10:00:00"
}

function viewerProps(): ModelViewerProps {
  return mocks.viewerProps as ModelViewerProps
}

beforeEach(() => {
  mocks.viewerProps = null
  mocks.content = { data: new Blob(["glTF"]), isError: false }
})

describe("AssetPreviewDialog", () => {
  it("Given 打开预览 When 模型加载完成 Then 经原文件接口加载，动画、表情、部件列表取自模型", () => {
    render(<AssetPreviewDialog knowledgeBaseId="12" document={DOCUMENT} onOpenChange={vi.fn()} />)

    expect(mocks.contentArgs).toEqual(["12", 41])
    expect(viewerProps().url).toBe("blob:model")
    for (const name of ["Idle", "Wave", "Angry", "Surprised", "Hand.R", "Head"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument()
    }
    expect(screen.getByText("部件（2）")).toBeInTheDocument()
  })

  it("Given 画布点选部件 When 选中 Then 显示部件名与模型材质，并回传选中态", () => {
    render(<AssetPreviewDialog knowledgeBaseId="12" document={DOCUMENT} onOpenChange={vi.fn()} />)

    fireEvent.click(screen.getByText("画布点选 Hand.R"))

    const card = screen.getByRole("region", { name: "选中部件" })
    expect(card).toHaveTextContent("Hand.R")
    expect(card).toHaveTextContent("Main")
    expect(card).toHaveTextContent("Grey")
    expect(viewerProps().selected).toBe("Hand.R")
  })

  it("Given 点击动画与表情 When 切换 Then 以受控 props 传给 ModelViewer", () => {
    render(<AssetPreviewDialog knowledgeBaseId="12" document={DOCUMENT} onOpenChange={vi.fn()} />)

    fireEvent.click(screen.getByRole("button", { name: "Wave" }))
    fireEvent.click(screen.getByRole("button", { name: "Angry" }))

    expect(viewerProps().animation).toEqual({ key: "Wave", seq: 1 })
    expect(viewerProps().expression).toBe("Angry")

    fireEvent.click(screen.getByRole("button", { name: "Head" }))
    expect(viewerProps().selected).toBe("Head")
  })

  it("Given 原文件读取失败 When 渲染 Then 显示加载失败", () => {
    mocks.content = { data: undefined, isError: true }
    render(<AssetPreviewDialog knowledgeBaseId="12" document={DOCUMENT} onOpenChange={vi.fn()} />)

    expect(screen.getByText("模型加载失败")).toBeInTheDocument()
  })
})
