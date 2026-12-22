import { describe, expect, it } from "vitest"
import type { SdocJob } from "../runtime/resolvers"
import type { CourseOutline, NarrationData } from "../sense-ui/core/model/content.schema"
import {
  approvableRows,
  approveAllBlocker,
  approveBlocker,
  buildReviewRows,
  filterRows,
  generateCourseBlocker,
  moveChapter,
  movePageToChapter,
  nextPendingIndex,
  outlineGroups,
  outlineStateOf,
  productionEstimate,
  productionPrompt,
  type ReviewDoc,
  removeChapter,
  reviewDocOf,
  reviewProgress,
  setOutlinePage,
  splitPoints
} from "./review-rows"

const DOC = "d1"

function narration(transcript: string, patch: Partial<NarrationData> = {}): NarrationData {
  return { transcript, cues: [], timing: "estimated", ...patch }
}

/** 四页演示：0 已通过、1 通过后改稿、2 待审核且有 AI 风险、3 无讲稿 */
function reviewDoc(outline: CourseOutline | null = null): ReviewDoc {
  return {
    uid: DOC,
    content: {
      root: "r",
      units: {
        r: { id: "r", semantic: "section", data: { course: { audience: "初中生" } } },
        n0: {
          id: "n0",
          semantic: "narration",
          data: narration("第一页。", { review: { status: "approved", transcriptHash: "h0" } })
        },
        n1: {
          id: "n1",
          semantic: "narration",
          data: narration("改过的第二页。", {
            review: { status: "approved", transcriptHash: "old" }
          })
        },
        n2: {
          id: "n2",
          semantic: "narration",
          data: narration("字".repeat(220), {
            transcriptMeta: { source: "ai", risks: [{ code: "JARGON", note: "RAG 未解释" }] }
          })
        },
        n3: { id: "n3", semantic: "narration", data: narration("  ") }
      },
      relations: []
    },
    pages: [
      { index: 0, narration: "n0" },
      { index: 1, narration: "n1" },
      { index: 2, narration: "n2" },
      { index: 3, narration: "n3" }
    ],
    course: { audience: "初中生" },
    outline
  }
}

const HASHES = { "第一页。": "h0", "改过的第二页。": "h1", ["字".repeat(220)]: "h2" }

function job(patch: Partial<SdocJob>): SdocJob {
  return {
    uid: "j",
    kind: "TRANSCRIPT",
    status: "RUNNING",
    progress: 0,
    input: {},
    targetDoc: { uid: DOC } as SdocJob["targetDoc"],
    createdAt: "2026-12-20T08:00:00Z",
    updatedAt: "2026-12-20T08:00:00Z",
    ...patch
  }
}

describe("buildReviewRows", () => {
  it("审核三态：通过、改稿待重新通过、待审核，无讲稿另计", () => {
    const rows = buildReviewRows({ doc: reviewDoc(), hashes: HASHES, jobs: [] })
    expect(rows.map((row) => row.approval)).toEqual(["approved", "stale", "pending", "none"])
  })

  it("风险含 AI 风险与读时推算的超时，按顺序排列；无讲稿的页没有风险", () => {
    const rows = buildReviewRows({ doc: reviewDoc(), hashes: HASHES, jobs: [] })
    expect(rows[2]?.risks.map((risk) => risk.code)).toEqual(["JARGON", "OVERTIME"])
    expect(rows[2]?.overtime).toBe(true)
    expect(rows[2]?.estimatedSeconds).toBe(55)
    expect(rows[2]?.targetSeconds).toBe(40)
    expect(rows[3]?.risks).toEqual([])
  })

  it("哈希未算好时视为未通过", () => {
    const rows = buildReviewRows({ doc: reviewDoc(), hashes: {}, jobs: [] })
    expect(rows[0]?.approval).toBe("stale")
  })

  it("目标时长与章节取自大纲", () => {
    const outline: CourseOutline = {
      status: "draft",
      chapters: [{ title: "第一章", pages: [2] }],
      pages: [{ index: 2, goal: "目标", points: [], seconds: 60 }]
    }
    const rows = buildReviewRows({ doc: reviewDoc(outline), hashes: HASHES, jobs: [] })
    expect(rows[2]?.targetSeconds).toBe(60)
    expect(rows[2]?.chapterTitle).toBe("第一章")
    // 220 字 55 秒，不超过 60 × 1.3
    expect(rows[2]?.overtime).toBe(false)
  })

  it("讲稿任务：进行中涉及的页标记任务，最近一次失败的页带失败任务", () => {
    const jobs = [
      job({ uid: "a", input: { pages: [1] } }),
      job({ uid: "b", status: "FAILED", input: { pages: [2] } }),
      job({ uid: "c", status: "SUCCEEDED", input: {}, createdAt: "2026-12-19T00:00:00Z" })
    ]
    const rows = buildReviewRows({ doc: reviewDoc(), hashes: HASHES, jobs })
    expect(rows[1]?.transcriptJob?.uid).toBe("a")
    expect(rows[0]?.transcriptJob).toBeNull()
    expect(rows[2]?.failedTranscriptJob?.uid).toBe("b")
    expect(rows[0]?.failedTranscriptJob).toBeNull()
  })
})

describe("筛选、进度与可一键通过的页", () => {
  const rows = buildReviewRows({ doc: reviewDoc(), hashes: HASHES, jobs: [] })

  it("只看有风险", () => {
    expect(filterRows(rows, "risky").map((row) => row.index)).toEqual([2])
    expect(filterRows(rows, "all")).toHaveLength(4)
  })

  it("进度只计有讲稿的页", () => {
    expect(reviewProgress(rows)).toEqual({ approved: 1, total: 3, risky: 1, pendingRisky: 1 })
  })

  it("全部通过的范围：有讲稿、无风险、未通过、没有进行中讲稿任务", () => {
    expect(approvableRows(rows).map((row) => row.index)).toEqual([1])
    expect(approveAllBlocker(rows)).toBeNull()
    const busy = buildReviewRows({
      doc: reviewDoc(),
      hashes: HASHES,
      jobs: [job({ input: {} })]
    })
    expect(approvableRows(busy)).toEqual([])
    expect(approveAllBlocker(busy)).toBe("讲稿生成中，完成后再通过")
  })

  it("单页通过不可用的原因", () => {
    expect(rows[3] && approveBlocker(rows[3], false)).toBe("本页没有讲稿")
    expect(rows[2] && approveBlocker(rows[2], true)).toBe("先保存讲稿（离开输入框即保存）")
    expect(rows[2] && approveBlocker(rows[2], false)).toBeNull()
  })

  it("通过后选中下一张未通过的卡片，没有时为 null", () => {
    expect(nextPendingIndex(rows, 0)).toBe(1)
    expect(nextPendingIndex(rows, 2)).toBeNull()
  })
})

describe("大纲状态与生成视频", () => {
  const outline: CourseOutline = { status: "approved", chapters: [], pages: [] }

  it("大纲状态：进行中优先，没有大纲时看最近任务是否失败", () => {
    expect(outlineStateOf(null, [], DOC)).toBe("none")
    expect(outlineStateOf(null, [job({ kind: "OUTLINE", status: "FAILED" })], DOC)).toBe("failed")
    expect(outlineStateOf(outline, [job({ kind: "OUTLINE" })], DOC)).toBe("running")
    expect(outlineStateOf(outline, [], DOC)).toBe("approved")
  })

  it("生成视频按顺序给出不可用原因，不要求大纲", () => {
    const rows = buildReviewRows({ doc: reviewDoc(), hashes: HASHES, jobs: [] })
    const base = { rows, jobs: [], docUid: DOC, avatarEnabled: true, digitalHumanId: "dh" }
    expect(generateCourseBlocker(base)).toBeNull()
    expect(generateCourseBlocker({ ...base, jobs: [job({ kind: "NARRATION" })] })).toBe(
      "任务进行中，完成后再生成"
    )
    expect(generateCourseBlocker({ ...base, digitalHumanId: undefined })).toBe(
      "先在课程设定中选择讲解数字人"
    )
    // 未开启数字人时不要求数字人
    expect(
      generateCourseBlocker({ ...base, avatarEnabled: false, digitalHumanId: undefined })
    ).toBeNull()
  })

  it("预估：待生成页、预计秒数、跳过的未通过页", () => {
    const rows = buildReviewRows({ doc: reviewDoc(), hashes: HASHES, jobs: [] })
    expect(productionEstimate(rows)).toEqual({ pages: [0], seconds: 1, skipped: 2 })
  })
})

describe("reviewDocOf", () => {
  const layouts = {
    paged: {
      design: { width: 1920, height: 1080 },
      pages: [
        {
          id: "p1",
          background: { kind: "color", color: "#000" },
          duration: { mode: "narration" },
          narration: "n0",
          layers: []
        }
      ]
    }
  }

  it("没有课程设定的演示也进审核台，课程设定为空对象", () => {
    const content = { root: "r", units: { r: { id: "r", semantic: "section", data: {} } } }
    expect(reviewDocOf({ uid: DOC, content, layouts })?.course).toEqual({})
  })

  it("设了课程设定时取出页序列与设定", () => {
    const parsed = reviewDocOf({ uid: DOC, content: reviewDoc().content, layouts })
    expect(parsed?.pages).toEqual([{ index: 0, narration: "n0", thumb: undefined }])
    expect(parsed?.course).toEqual({ audience: "初中生" })
  })
})

describe("大纲编辑", () => {
  const outline: CourseOutline = {
    status: "approved",
    chapters: [
      { title: "一", pages: [1, 0] },
      { title: "二", pages: [] }
    ],
    pages: [{ index: 0, goal: "旧", points: [], seconds: 30 }]
  }

  it("分组：章内按页序，其余页未分章", () => {
    expect(outlineGroups(outline, 3)).toEqual({
      chapters: [
        { title: "一", pages: [0, 1] },
        { title: "二", pages: [] }
      ],
      unassigned: [2]
    })
  })

  it("改页、移页、移章、删空章，修改后回到草稿", () => {
    const edited = setOutlinePage(outline, 0, { goal: "新" }, 40)
    expect(edited.status).toBe("draft")
    expect(edited.pages[0]?.goal).toBe("新")
    expect(setOutlinePage(outline, 2, { seconds: 50 }, 40).pages.at(-1)).toEqual({
      index: 2,
      goal: "",
      points: [],
      seconds: 50
    })
    expect(movePageToChapter(outline, 1, 1).chapters.map((c) => c.pages)).toEqual([[0], [1]])
    expect(moveChapter(outline, 0, 1).chapters.map((c) => c.title)).toEqual(["二", "一"])
    expect(moveChapter(outline, 0, -1)).toBe(outline)
    expect(removeChapter(outline, 0)).toBe(outline)
    expect(removeChapter(outline, 1).chapters).toHaveLength(1)
  })

  it("要点按顿号或逗号拆分", () => {
    expect(splitPoints("效率、参与度, 成本，")).toEqual(["效率", "参与度", "成本"])
  })
})

describe("productionPrompt", () => {
  it("Given 后端预估已到 When 生成提示 Then 用其秒数并带积分", () => {
    expect(
      productionPrompt({ pages: [0, 2], seconds: 50 }, { narrationSeconds: 62, credits: 180 }, true)
    ).toBe("2 页待生成配音与数字人，预计 62 秒、约 180 积分")
  })

  it("Given 后端预估取不到 When 生成提示 Then 用前端估算秒数并省略积分", () => {
    expect(productionPrompt({ pages: [1], seconds: 30 }, null, true)).toBe(
      "1 页待生成配音与数字人，预计 30 秒"
    )
  })

  it("Given 未开启数字人 When 生成提示 Then 只说配音", () => {
    expect(productionPrompt({ pages: [1], seconds: 30 }, null, false)).toBe(
      "1 页待生成配音，预计 30 秒"
    )
  })
})
