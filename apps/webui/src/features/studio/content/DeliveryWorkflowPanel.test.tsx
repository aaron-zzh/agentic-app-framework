/**
 * 交付工作流 capability 对称性与一键完成交付组件测试。
 * @author AaronZZH & Kiro
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type {
  AigcProject,
  AigcProjectConfigSnapshot,
  AigcProjectObject,
  AigcReview
} from "@/lib/api/rest/ai/aigc"

function mutation() {
  return { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }
}

const state = vi.hoisted(() => ({
  reviews: [] as AigcReview[],
  configuration: null as Pick<AigcProjectConfigSnapshot, "snapshot"> | null,
  works: [] as Array<{ deliverableSetObjectId: number; manifestObjectVersionId: number }>,
  calls: [] as string[],
  evaluate: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  freeze: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  submit: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  approve: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  returnReview: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  collect: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  lifecycle: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  fetchProject: vi.fn()
}))

vi.mock("@/lib/api/rest/ai/aigc", () => ({
  useAigcReviews: () => ({ data: state.reviews }),
  useAigcCompletionEvidence: () => ({ data: undefined }),
  useAigcProjectConfiguration: () => ({ data: state.configuration, isSuccess: true }),
  useAigcWorks: () => ({ data: { list: state.works } }),
  useEvaluateAigcDeliverableSet: () => state.evaluate,
  useFreezeAigcDeliverableSet: () => state.freeze,
  useSubmitAigcReview: () => state.submit,
  useApproveAigcProjectReview: () => state.approve,
  useReturnAigcProjectReview: () => state.returnReview,
  useCollectAigcWork: () => state.collect,
  useAigcProjectLifecycle: () => state.lifecycle,
  useFetchAigcProject: () => state.fetchProject
}))
vi.mock("@/lib/notification", () => ({
  notify: { success: vi.fn(), error: vi.fn() }
}))

import { DeliveryWorkflowPanel } from "./DeliveryWorkflowPanel"

const deliverableSet = {
  id: 12,
  objectType: "deliverable_set",
  blueprintTemplateKey: "deliverableSet",
  adoptedVersionId: 31,
  stableKey: "deliverable-set"
} as AigcProjectObject

function project(status: AigcProject["status"]): AigcProject {
  return { id: 7, status, graphRevision: 4, version: 2 } as AigcProject
}

/** 冻结快照：reviewRequired 决定交付包是否需要审核。 */
function reviewSnapshot(reviewRequired: boolean): Pick<AigcProjectConfigSnapshot, "snapshot"> {
  return {
    snapshot: {
      slotTemplates: [],
      processPolicy: { reviewRequired, publicationPolicy: "NONE", confirmationGateKeys: [] },
      deliverableSets: [
        {
          setTemplateKey: "deliverableSet",
          completionMode: "ALL_REQUIRED",
          reviewMode: reviewRequired ? "PROJECT" : "NONE",
          publicationPolicy: "NONE"
        }
      ]
    }
  }
}

const denied = {
  canEvaluate: false,
  canFreeze: false,
  canSubmitReview: false,
  canDecideReview: false,
  canCollect: false,
  canComplete: false
}

const granted = {
  canEvaluate: true,
  canFreeze: true,
  canSubmitReview: true,
  canDecideReview: true,
  canCollect: true,
  canComplete: true
}

function openStepOperations() {
  fireEvent.click(screen.getByRole("button", { name: /分步操作/ }))
}

describe("DeliveryWorkflowPanel capability gates", () => {
  beforeEach(() => {
    state.reviews = []
    state.configuration = reviewSnapshot(true)
    state.works = []
    state.calls = []
    for (const item of [
      state.evaluate,
      state.freeze,
      state.submit,
      state.approve,
      state.returnReview,
      state.collect,
      state.lifecycle
    ]) {
      Object.assign(item, mutation())
    }
    state.fetchProject.mockReset()
  })

  it("无 capability 时不渲染可变更入口", () => {
    render(
      <DeliveryWorkflowPanel project={project("CREATING")} objects={[deliverableSet]} {...denied} />
    )
    expect(screen.queryByRole("button", { name: /完成交付/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /分步操作/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /评估证据/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /冻结 Manifest/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /提交 Review/ })).not.toBeInTheDocument()
  })

  it("evaluate 与 freeze 分别由 read/update capability 控制并调用对应 handler", () => {
    const evaluation = {
      complete: true,
      graphRevision: 4,
      evidenceHash: "hash-4",
      blockers: [],
      includedProjectObjectIds: [12]
    }
    state.evaluate.mutate.mockImplementation(
      (_input: unknown, options?: { onSuccess?: (result: typeof evaluation) => void }) =>
        options?.onSuccess?.(evaluation)
    )
    render(
      <DeliveryWorkflowPanel
        project={project("CREATING")}
        objects={[deliverableSet]}
        {...denied}
        canEvaluate
        canFreeze
      />
    )

    // 缺少后续步骤权限时不提供一键完成交付
    expect(screen.queryByRole("button", { name: /完成交付/ })).not.toBeInTheDocument()
    openStepOperations()
    fireEvent.click(screen.getByRole("button", { name: /评估证据/ }))
    expect(state.evaluate.mutate).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole("button", { name: /冻结 Manifest/ }))
    expect(state.freeze.mutate).toHaveBeenCalledOnce()
  })

  it("submit 与 decision 使用不同 capability 且 handler 同步门控", () => {
    const { rerender } = render(
      <DeliveryWorkflowPanel
        project={project("CREATING")}
        objects={[deliverableSet]}
        {...denied}
        canSubmitReview
      />
    )
    openStepOperations()
    fireEvent.click(screen.getByRole("button", { name: /提交 Review/ }))
    expect(state.submit.mutate).toHaveBeenCalledOnce()

    state.reviews = [
      {
        reviewObjectId: 51,
        reviewVersion: 1,
        subjectObjectId: 12,
        subjectObjectVersionId: 31,
        evidenceHash: "hash-4",
        status: "PENDING"
      } as AigcReview
    ]
    rerender(
      <DeliveryWorkflowPanel
        project={project("REVIEWING")}
        objects={[deliverableSet]}
        {...denied}
        canDecideReview
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /通过/ }))
    expect(state.approve.mutate).toHaveBeenCalledOnce()
  })

  it("collect capability 仅在交付状态开放收录 handler", () => {
    state.reviews = [
      {
        reviewObjectId: 51,
        reviewVersion: 1,
        subjectObjectId: 12,
        subjectObjectVersionId: 31,
        evidenceHash: "hash-4",
        status: "APPROVED"
      } as AigcReview
    ]
    render(
      <DeliveryWorkflowPanel
        project={project("DELIVERING")}
        objects={[deliverableSet]}
        {...denied}
        canCollect
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /收录为 Work/ }))
    expect(state.collect.mutate).toHaveBeenCalledOnce()
  })
})

describe("DeliveryWorkflowPanel 一键完成交付", () => {
  beforeEach(() => {
    state.reviews = []
    state.configuration = reviewSnapshot(true)
    state.works = []
    state.calls = []
    for (const item of [
      state.evaluate,
      state.freeze,
      state.submit,
      state.approve,
      state.returnReview,
      state.collect,
      state.lifecycle
    ]) {
      Object.assign(item, mutation())
    }
    let version = 2
    state.fetchProject.mockReset()
    state.fetchProject.mockImplementation(async () => {
      version += 1
      return { id: 7, graphRevision: 4, version } as AigcProject
    })
  })

  function record<T>(name: string, value: T) {
    return async () => {
      state.calls.push(name)
      return value
    }
  }

  it("Given 全部权限 When 点击完成交付 Then 按顺序评估、冻结、提交、批准、收录并完成", async () => {
    state.evaluate.mutateAsync.mockImplementation(
      record("evaluate", {
        complete: true,
        graphRevision: 4,
        evidenceHash: "hash-9",
        blockers: [],
        includedProjectObjectIds: [12]
      })
    )
    state.freeze.mutateAsync.mockImplementation(record("freeze", { id: 40 }))
    state.submit.mutateAsync.mockImplementation(
      record("submit", { reviewObjectId: 51, reviewVersion: 1, subjectObjectVersionId: 40 })
    )
    state.approve.mutateAsync.mockImplementation(
      record("approve", { reviewObjectId: 51, reviewVersion: 2, subjectObjectVersionId: 40 })
    )
    state.collect.mutateAsync.mockImplementation(record("collect", { id: 1 }))
    state.lifecycle.mutateAsync.mockImplementation(record("complete", { id: 7 }))

    render(
      <DeliveryWorkflowPanel
        project={project("ADOPTING")}
        objects={[deliverableSet]}
        {...granted}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /完成交付/ }))

    await waitFor(() => expect(state.lifecycle.mutateAsync).toHaveBeenCalledOnce())
    expect(state.calls).toEqual(["evaluate", "freeze", "submit", "approve", "collect", "complete"])
    expect(state.freeze.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ expectedEvidenceHash: "hash-9", expectedProjectVersion: 4 })
    )
    expect(state.submit.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ manifestObjectVersionId: 40 })
    )
    expect(state.approve.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        reviewObjectId: 51,
        expectedReviewVersion: 1,
        expectedManifestObjectVersionId: 40
      })
    )
    expect(state.collect.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ manifestObjectVersionId: 40 })
    )
    expect(state.lifecycle.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ action: "complete", expectedProjectVersion: 8 })
    )
  })

  it("Given 评估存在阻塞项 When 完成交付 Then 展示阻塞项且不冻结", async () => {
    state.evaluate.mutateAsync.mockResolvedValue({
      complete: false,
      graphRevision: 4,
      evidenceHash: "hash-9",
      blockers: ["首页尚未采用"],
      includedProjectObjectIds: []
    })

    render(
      <DeliveryWorkflowPanel
        project={project("ADOPTING")}
        objects={[deliverableSet]}
        {...granted}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /完成交付/ }))

    expect(await screen.findByText("交付证据尚未满足，已停止")).toBeInTheDocument()
    expect(screen.getByText("• 首页尚未采用")).toBeInTheDocument()
    expect(state.freeze.mutateAsync).not.toHaveBeenCalled()
  })

  it("Given 某一步失败 When 完成交付 Then 立即停止并显示该步错误", async () => {
    state.evaluate.mutateAsync.mockResolvedValue({
      complete: true,
      graphRevision: 4,
      evidenceHash: "hash-9",
      blockers: [],
      includedProjectObjectIds: [12]
    })
    state.freeze.mutateAsync.mockResolvedValue({ id: 40 })
    state.submit.mutateAsync.mockRejectedValue(new Error("版本冲突"))

    render(
      <DeliveryWorkflowPanel
        project={project("ADOPTING")}
        objects={[deliverableSet]}
        {...granted}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /完成交付/ }))

    expect(await screen.findByText("「提交审核」失败，已停止")).toBeInTheDocument()
    expect(screen.getByText(/版本冲突/)).toBeInTheDocument()
    expect(state.approve.mutateAsync).not.toHaveBeenCalled()
    expect(state.lifecycle.mutateAsync).not.toHaveBeenCalled()
  })

  it("Given 审核已通过且处于交付中 When 完成交付 Then 从收录作品继续", async () => {
    state.reviews = [
      {
        reviewObjectId: 51,
        reviewVersion: 2,
        subjectObjectId: 12,
        subjectObjectVersionId: 31,
        evidenceHash: "hash-4",
        status: "APPROVED"
      } as AigcReview
    ]
    state.collect.mutateAsync.mockImplementation(record("collect", { id: 1 }))
    state.lifecycle.mutateAsync.mockImplementation(record("complete", { id: 7 }))

    render(
      <DeliveryWorkflowPanel
        project={project("DELIVERING")}
        objects={[deliverableSet]}
        {...granted}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /完成交付/ }))

    await waitFor(() => expect(state.lifecycle.mutateAsync).toHaveBeenCalledOnce())
    expect(state.calls).toEqual(["collect", "complete"])
    expect(state.collect.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ manifestObjectVersionId: 31 })
    )
    expect(state.evaluate.mutateAsync).not.toHaveBeenCalled()
  })

  it("Given 免审快照 When 点击完成交付 Then 只评估、冻结、收录并完成，无需审核权限", async () => {
    state.configuration = reviewSnapshot(false)
    state.evaluate.mutateAsync.mockImplementation(
      record("evaluate", {
        complete: true,
        graphRevision: 4,
        evidenceHash: "hash-9",
        blockers: [],
        includedProjectObjectIds: [12]
      })
    )
    state.freeze.mutateAsync.mockImplementation(record("freeze", { id: 40 }))
    state.collect.mutateAsync.mockImplementation(record("collect", { id: 1 }))
    state.lifecycle.mutateAsync.mockImplementation(record("complete", { id: 7 }))

    render(
      <DeliveryWorkflowPanel
        project={project("ADOPTING")}
        objects={[deliverableSet]}
        {...granted}
        canSubmitReview={false}
        canDecideReview={false}
      />
    )
    expect(
      screen.getByText("依次评估证据 → 冻结交付清单 → 收录作品 → 完成项目")
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: /完成交付/ }))

    await waitFor(() => expect(state.lifecycle.mutateAsync).toHaveBeenCalledOnce())
    expect(state.calls).toEqual(["evaluate", "freeze", "collect", "complete"])
    expect(state.submit.mutateAsync).not.toHaveBeenCalled()
    expect(state.approve.mutateAsync).not.toHaveBeenCalled()
    expect(state.collect.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ manifestObjectVersionId: 40 })
    )
  })

  it("Given 免审快照 When 展开分步操作 Then 冻结按钮为冻结并进入交付且无提交审核", () => {
    state.configuration = reviewSnapshot(false)
    render(
      <DeliveryWorkflowPanel
        project={project("CREATING")}
        objects={[deliverableSet]}
        {...granted}
      />
    )
    openStepOperations()
    expect(screen.getByRole("button", { name: /冻结并进入交付/ })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /提交 Review/ })).not.toBeInTheDocument()
  })

  it("Given 已采用的可选对象 When 评估 Then 默认纳入；取消勾选后不再纳入", async () => {
    const adoptedOptional = {
      id: 21,
      parentId: 12,
      contractRole: "OPTIONAL",
      adoptedVersionId: 88,
      stableKey: "imageHighlight",
      title: "合成海报"
    } as AigcProjectObject
    const pendingOptional = {
      id: 22,
      parentId: 12,
      contractRole: "OPTIONAL",
      adoptedVersionId: null,
      stableKey: "voiceover",
      title: "配音"
    } as AigcProjectObject
    state.evaluate.mutateAsync.mockResolvedValue({
      complete: false,
      graphRevision: 4,
      evidenceHash: "hash-9",
      blockers: ["x"],
      includedProjectObjectIds: []
    })

    render(
      <DeliveryWorkflowPanel
        project={project("ADOPTING")}
        objects={[deliverableSet, adoptedOptional, pendingOptional]}
        {...granted}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /完成交付/ }))
    await waitFor(() =>
      expect(state.evaluate.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ includedOptionalObjectIds: [21] })
      )
    )

    fireEvent.click(screen.getByRole("checkbox", { name: /合成海报/ }))
    fireEvent.click(screen.getByRole("button", { name: /完成交付/ }))
    await waitFor(() =>
      expect(state.evaluate.mutateAsync).toHaveBeenLastCalledWith(
        expect.objectContaining({ includedOptionalObjectIds: [] })
      )
    )
  })
})
