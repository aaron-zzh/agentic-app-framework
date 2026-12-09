/**
 * 知识库侧 3D 资产预览对话框单元测试（AAF-131 #13105，AAF-133 #13313 迁入）：
 * 经知识库侧资产接口加载、列表取自已加载模型、点选部件显示材质、无权限提示。
 *
 * ModelViewer 依赖 WebGL，替换为在挂载时回调 onLoad 并提供点选入口的替身。
 * @author AaronZZH & Kiro
 */

import { fireEvent, render, screen } from "@testing-library/react"
import { useEffect } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { ModelViewerProps } from "@/features/scene3d/viewer/ModelViewer"
import type { ModelInfo } from "@/features/scene3d/viewer/model-binding"
import { ApiError } from "@/lib/api/errors"

const mocks = vi.hoisted(() => ({
  viewerProps: null as unknown,
  file: {
    data: undefined as Blob | undefined,
    isError: false,
    error: null as unknown,
    refetch: () => undefined
  },
  fileArgs: [] as unknown[]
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

vi.mock("@/lib/api/rest/asset", () => ({
  useAssetKnowledgeModelFile: (...args: unknown[]) => {
    mocks.fileArgs = args
    return mocks.file
  }
}))

import { AssetPreviewDialog } from "./AssetPreviewDialog"

const DOCUMENT = { id: 41, title: "RobotExpressive" }

function viewerProps(): ModelViewerProps {
  return mocks.viewerProps as ModelViewerProps
}

function renderDialog() {
  return render(
    <AssetPreviewDialog
      knowledgeBaseId="12"
      document={DOCUMENT}
      drivenParts={null}
      displayNames={null}
      onOpenChange={vi.fn()}
    />
  )
}

beforeEach(() => {
  mocks.viewerProps = null
  mocks.file = {
    data: new Blob(["glTF"]),
    isError: false,
    error: null,
    refetch: () => undefined
  }
})

describe("AssetPreviewDialog", () => {
  it("Given 打开预览 When 模型加载完成 Then 经知识库侧资产接口加载，动画、表情、部件列表取自模型", () => {
    renderDialog()

    expect(mocks.fileArgs).toEqual(["12", 41])
    expect(viewerProps().url).toBe("blob:model")
    for (const name of ["Idle", "Wave", "Angry", "Surprised", "Hand.R", "Head"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument()
    }
    expect(screen.getByText("部件（2）")).toBeInTheDocument()
  })

  it("Given 画布点选部件 When 选中 Then 显示部件名与模型材质，并回传选中态", () => {
    renderDialog()

    fireEvent.click(screen.getByText("画布点选 Hand.R"))

    const card = screen.getByRole("region", { name: "选中部件" })
    expect(card).toHaveTextContent("Hand.R")
    expect(card).toHaveTextContent("Main")
    expect(card).toHaveTextContent("Grey")
    expect(viewerProps().selected).toBe("Hand.R")
  })

  it("Given 点击动画与表情 When 切换 Then 以受控 props 传给 ModelViewer", () => {
    renderDialog()

    fireEvent.click(screen.getByRole("button", { name: "Wave" }))
    fireEvent.click(screen.getByRole("button", { name: "Angry" }))

    expect(viewerProps().animation).toEqual({ key: "Wave", seq: 1 })
    expect(viewerProps().expression).toBe("Angry")

    fireEvent.click(screen.getByRole("button", { name: "Head" }))
    expect(viewerProps().selected).toBe("Head")
  })

  it("Given 无知识库读权限 When 文件接口返回 403 Then 提示无权预览且不给重试", () => {
    mocks.file = {
      data: undefined,
      isError: true,
      error: new ApiError(403, "Forbidden"),
      refetch: () => undefined
    }
    renderDialog()

    expect(screen.getByText("无权预览：需要该知识库的读权限")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "重试" })).not.toBeInTheDocument()
  })
})
