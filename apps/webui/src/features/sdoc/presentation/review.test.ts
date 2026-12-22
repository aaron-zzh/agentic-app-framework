// 讲稿哈希用 Web Crypto（crypto.subtle），jsdom 环境不提供，本文件在 node 环境运行
import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import type { ContentLayer, NarrationData } from "../sense-ui/core/model/content.schema"
import { narrationDataSchema } from "../sense-ui/core/model/content.schema"
import {
  approvePatch,
  courseOf,
  estimateSeconds,
  isApproved,
  pageRate,
  pageRisks,
  pageTargetSeconds,
  transcriptHash
} from "./review"

function narration(patch: Partial<NarrationData>): NarrationData {
  return { transcript: "第一句。", cues: [], timing: "estimated", ...patch }
}

describe("transcriptHash", () => {
  it("与后端同一组测试向量：abc 与中文讲稿，去首尾空白后计算", async () => {
    expect(await transcriptHash("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    )
    expect(await transcriptHash(" \n abc\u3000\t")).toBe(await transcriptHash("abc"))
    const chinese = "你好，世界。"
    const expected = createHash("sha256").update(chinese, "utf8").digest("hex")
    expect(await transcriptHash(chinese)).toBe(expected)
    expect(expected).toBe("6ac5565122a5e33aa2289d893a24f2aafe9ab98a42f5128e736dbce6c6e6de8c")
  })
})

describe("isApproved", () => {
  it("只有 approved 且哈希等于当前讲稿哈希才算通过", async () => {
    const hash = await transcriptHash("第一句。")
    const approved = narration({ review: { status: "approved", transcriptHash: hash } })
    expect(isApproved(approved, hash)).toBe(true)
    expect(isApproved(approved, await transcriptHash("改过的讲稿。"))).toBe(false)
    expect(isApproved(narration({ review: { status: "pending" } }), hash)).toBe(false)
    expect(isApproved(narration({}), hash)).toBe(false)
    expect(isApproved(null, hash)).toBe(false)
  })
})

describe("estimateSeconds", () => {
  it("非空白字符 × 250 毫秒 ÷ 语速，语速非正按 1.0", () => {
    // 8 个非空白字符（含标点），空格与换行不计
    expect(estimateSeconds("你好， 世界。\n再见", 1)).toBe(2)
    expect(estimateSeconds("你好， 世界。\n再见", 2)).toBe(1)
    expect(estimateSeconds("你好， 世界。\n再见", 0)).toBe(2)
    expect(estimateSeconds("", 1)).toBe(0)
  })
})

describe("pageTargetSeconds 与 pageRate", () => {
  it("目标时长：大纲优先，其次课程设定，默认 40", () => {
    expect(pageTargetSeconds({ seconds: 35 }, { pageSeconds: 60 })).toBe(35)
    expect(pageTargetSeconds(undefined, { pageSeconds: 60 })).toBe(60)
    expect(pageTargetSeconds()).toBe(40)
  })

  it("语速：课程设定优先，其次上次配音，默认 1.0", () => {
    const voiced = narration({ voice: { voice: "v", rate: 1.5, model: "m" } })
    expect(pageRate(voiced, { rate: 0.8 })).toBe(0.8)
    expect(pageRate(voiced, {})).toBe(1.5)
    expect(pageRate(narration({}))).toBe(1)
  })
})

describe("pageRisks", () => {
  it("带出 AI 风险；超过目标 1.3 倍时加超时，说明含估算与目标秒数", () => {
    // 目标 40 秒的 1.3 倍为 52 秒：220 字 = 55 秒超时，200 字 = 50 秒不超
    const meta = { source: "ai" as const, risks: [{ code: "JARGON" as const, note: "RAG 未解释" }] }
    expect(
      pageRisks(narration({ transcript: "字".repeat(220), transcriptMeta: meta }), 40)
    ).toEqual([
      { code: "JARGON", note: "RAG 未解释" },
      { code: "OVERTIME", note: "约 55 秒，目标 40 秒" }
    ])
    expect(pageRisks(narration({ transcript: "字".repeat(200) }), 40)).toEqual([])
    // 语速 2.0 时同样字数不超
    expect(pageRisks(narration({ transcript: "字".repeat(220) }), 40, 2)).toEqual([])
  })
})

describe("approvePatch", () => {
  it("写入 approved、哈希、通过人与 ISO 时间", () => {
    const now = new Date("2026-12-20T08:00:00Z")
    expect(approvePatch("h", 1, now)).toEqual({
      status: "approved",
      transcriptHash: "h",
      by: 1,
      at: "2026-12-20T08:00:00.000Z"
    })
  })
})

/** 只有内容根 section 的内容层；course 为空时不写课程设定 */
function contentWith(course?: Record<string, unknown>): ContentLayer {
  return {
    root: "r",
    units: {
      r: { id: "r", semantic: "section", data: course ? { title: "课", course } : { title: "课" } }
    },
    relations: []
  }
}

describe("courseOf", () => {
  it("读内容根 section 的 data.course；没有时为 null，数字人开关原样带出", () => {
    expect(courseOf(contentWith())).toBeNull()
    expect(courseOf(contentWith({ avatarEnabled: true, pageSeconds: 40 }))).toEqual({
      avatarEnabled: true,
      pageSeconds: 40
    })
  })
})

describe("narrationDataSchema 容错", () => {
  it("风险或审核状态形状不合法时视为没有，不影响整页数据", () => {
    const parsed = narrationDataSchema.safeParse({
      transcript: "讲稿。",
      cues: [],
      timing: "estimated",
      transcriptMeta: { source: "ai", risks: [{ code: "OVERTIME", note: "不存储" }] },
      review: { status: "unknown" }
    })
    expect(parsed.success).toBe(true)
    expect(parsed.data?.transcriptMeta?.risks).toBeUndefined()
    expect(parsed.data?.review).toBeUndefined()
  })
})
