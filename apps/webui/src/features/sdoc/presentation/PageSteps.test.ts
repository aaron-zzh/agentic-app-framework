import { describe, expect, it } from "vitest"
import type { SdocJob } from "../runtime/resolvers"
import type { NarrationData } from "../sense-ui/core/model/content.schema"
import { latestStepJobs, pageStepsOf } from "./PageSteps"

function narration(patch: Partial<NarrationData>): NarrationData {
  return { transcript: "第一句。", cues: [], timing: "estimated", ...patch }
}

function job(patch: Partial<SdocJob>): SdocJob {
  return {
    uid: "j1",
    kind: "NARRATION",
    status: "RUNNING",
    progress: 40,
    input: {},
    targetDoc: { uid: "d1" } as SdocJob["targetDoc"],
    createdAt: "2026-12-20T09:00:00Z",
    updatedAt: "2026-12-20T09:00:00Z",
    ...patch
  }
}

describe("pageStepsOf", () => {
  it("没有讲稿时三步都待做，配音与数字人不可点", () => {
    const steps = pageStepsOf(narration({ transcript: "" }), 3000, {})
    expect(steps.map((step) => step.state)).toEqual(["todo", "todo", "todo"])
    expect(steps.map((step) => step.runnable)).toEqual([false, false, false])
    expect(steps[1]?.detail).toBe("需先写讲稿")
  })

  it("有 AI 讲稿未配音时讲稿完成，可配音，数字人需先配音", () => {
    const steps = pageStepsOf(narration({ transcriptMeta: { source: "ai" } }), 3000, {})
    expect(steps.map((step) => step.state)).toEqual(["done", "todo", "todo"])
    expect(steps[0]?.detail).toBe("AI")
    expect(steps[1]?.runnable).toBe(true)
    expect(steps[2]?.runnable).toBe(false)
  })

  it("已配音且数字人过期时显示实际时长与过期", () => {
    const steps = pageStepsOf(
      narration({ timing: "audio", avatar: { stale: true } } as Partial<NarrationData>),
      12_400,
      {}
    )
    expect(steps[1]).toMatchObject({ state: "done", detail: "12 秒" })
    expect(steps[2]).toMatchObject({ state: "stale", detail: "已过期", runnable: true })
  })

  it("配音任务进行中时为进行中且不可重复点，数字人任务失败时为失败且带任务", () => {
    const failed = job({
      uid: "j2",
      kind: "AVATAR",
      status: "FAILED",
      failureMessage: "配音文件无法读取"
    })
    const steps = pageStepsOf(narration({ timing: "audio" }), 3000, {
      NARRATION: job({}),
      AVATAR: failed
    })
    expect(steps[1]).toMatchObject({ state: "running", runnable: false })
    expect(steps[2]).toMatchObject({ state: "failed", job: failed })
  })
})

describe("latestStepJobs", () => {
  it("只取本文档且页范围含本页的最近一次任务", () => {
    const older = job({ uid: "old", createdAt: "2026-12-20T08:00:00Z", input: { pages: [0] } })
    const newer = job({ uid: "new", createdAt: "2026-12-20T09:30:00Z" })
    const otherPage = job({ uid: "p2", createdAt: "2026-12-20T10:00:00Z", input: { pages: [2] } })
    const otherDoc = job({ uid: "d2", targetDoc: { uid: "d2" } as SdocJob["targetDoc"] })
    const exported = job({ uid: "e", kind: "EXPORT" })
    const latest = latestStepJobs([older, otherPage, newer, otherDoc, exported], "d1", 0)
    expect(latest.NARRATION?.uid).toBe("new")
    expect(Object.keys(latest)).toEqual(["NARRATION"])
  })
})
