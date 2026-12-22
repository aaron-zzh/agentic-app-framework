import { describe, expect, it } from "vitest"
import type { SdocJob } from "../runtime/resolvers"
import {
  type ContentLayer,
  type PageInsight,
  pageInsightSchema
} from "../sense-ui/core/model/content.schema"
import {
  findPageInsight,
  insightJobState,
  insightSkipOf,
  isInsightEmpty,
  manualInsight,
  pointsFromText,
  pointsToText,
  termsFromText,
  termsToText,
  withInsightData,
  withoutInsight
} from "./insight"

const INSIGHT: PageInsight = {
  kind: "insight",
  source: "ai",
  summary: "本页讲智能体的定义。",
  points: ["能感知", "能行动"],
  terms: [{ term: "智能体", explain: "能自主行动的程序" }],
  inputHash: "h1",
  generatedAt: "2026-12-20T00:00:00Z"
}

function contentOf(): ContentLayer {
  return {
    root: "root",
    relations: [],
    units: {
      root: { id: "root", semantic: "section", data: {}, children: ["s1", "s2"] },
      s1: { id: "s1", semantic: "section", data: { title: "第 1 页" }, children: ["t1", "i1"] },
      s2: { id: "s2", semantic: "section", data: { title: "第 2 页" }, children: ["t2"] },
      t1: { id: "t1", semantic: "text", data: { paragraphs: [] } },
      t2: { id: "t2", semantic: "text", data: { paragraphs: [] } },
      i1: { id: "i1", semantic: "annotation", data: { ...INSIGHT, extra: 1 } }
    }
  }
}

function job(patch: Partial<SdocJob>): SdocJob {
  return {
    uid: "j1",
    kind: "INSIGHT",
    status: "SUCCEEDED",
    progress: 100,
    input: { pages: [0] },
    targetDoc: { uid: "doc" } as SdocJob["targetDoc"],
    createdAt: "2026-12-20T01:00:00Z",
    updatedAt: "2026-12-20T01:00:00Z",
    ...patch
  }
}

describe("pageInsightSchema", () => {
  it("Given 要点与术语中有不合法的项 When 解析 Then 只丢弃不合法的项", () => {
    const parsed = pageInsightSchema.parse({
      kind: "insight",
      summary: "摘要",
      points: ["要点一", 3, null, "要点二"],
      terms: [{ term: "术语", explain: "解释" }, { term: "缺解释" }, "x"]
    })
    expect(parsed.points).toEqual(["要点一", "要点二"])
    expect(parsed.terms).toEqual([{ term: "术语", explain: "解释" }])
    expect(parsed.source).toBe("ai")
  })

  it("Given 要点不是数组 When 解析 Then 为空数组", () => {
    expect(pageInsightSchema.parse({ kind: "insight", points: "x" }).points).toEqual([])
  })
})

describe("findPageInsight", () => {
  it("Given 页 section 下有解读注释 When 查找 Then 返回单元 id 与解读", () => {
    const found = findPageInsight(contentOf(), "s1")
    expect(found?.id).toBe("i1")
    expect(found?.insight.summary).toBe("本页讲智能体的定义。")
  })

  it("Given 没有解读或没有页单元 When 查找 Then 为 null", () => {
    expect(findPageInsight(contentOf(), "s2")).toBeNull()
    expect(findPageInsight(contentOf(), undefined)).toBeNull()
  })

  it("Given annotation 的 kind 不是 insight When 查找 Then 忽略", () => {
    const content = contentOf()
    content.units.i1 = { id: "i1", semantic: "annotation", data: { kind: "note" } }
    expect(findPageInsight(content, "s1")).toBeNull()
  })
})

describe("编辑框文本互转", () => {
  it("Given 多行要点 When 解析 Then 去空白与空行", () => {
    expect(pointsFromText(" 一 \n\n二\r\n")).toEqual(["一", "二"])
    expect(pointsToText(["一", "二"])).toBe("一\n二")
  })

  it("Given 多行术语 When 解析 Then 在第一个冒号处拆分，没有冒号时整行为术语", () => {
    expect(termsFromText("智能体：能行动的程序\nAPI: 接口：约定\n 模型 \n：无名")).toEqual([
      { term: "智能体", explain: "能行动的程序" },
      { term: "API", explain: "接口：约定" },
      { term: "模型", explain: "" }
    ])
    expect(
      termsToText([
        { term: "智能体", explain: "程序" },
        { term: "模型", explain: "" }
      ])
    ).toBe("智能体：程序\n模型")
  })
})

describe("manualInsight", () => {
  it("Given 老师改写 When 生成 Then 来源为 manual、去空白丢空项并保留哈希", () => {
    const next = manualInsight(INSIGHT, {
      summary: "  新摘要 ",
      points: [" 一 ", "", "二"],
      terms: [
        { term: " 术语 ", explain: " 解释 " },
        { term: "  ", explain: "无名" }
      ]
    })
    expect(next).toEqual({
      ...INSIGHT,
      source: "manual",
      summary: "新摘要",
      points: ["一", "二"],
      terms: [{ term: "术语", explain: "解释" }]
    })
  })

  it("Given 条数超出上限 When 生成 Then 截断到 5 条", () => {
    const next = manualInsight(INSIGHT, {
      summary: "",
      points: ["1", "2", "3", "4", "5", "6"],
      terms: []
    })
    expect(next.points).toHaveLength(5)
    expect(isInsightEmpty({ ...next, points: [] })).toBe(true)
  })
})

describe("withInsightData / withoutInsight", () => {
  it("Given 解读单元 When 改写 Then 替换 data 并保留未识别字段", () => {
    const content = withInsightData(contentOf(), "i1", { ...INSIGHT, source: "manual" })
    expect(content.units.i1?.data).toMatchObject({ source: "manual", extra: 1 })
  })

  it("Given 解读单元 When 删除 Then 单元与 section 的引用都去掉，其余不变", () => {
    const before = contentOf()
    const content = withoutInsight(before, "i1")
    expect(content.units.i1).toBeUndefined()
    expect(content.units.s1?.children).toEqual(["t1"])
    expect(content.units.s2).toBe(before.units.s2)
  })

  it("Given 单元不存在 When 改写或删除 Then 不变", () => {
    const content = contentOf()
    expect(withInsightData(content, "nope", INSIGHT)).toBe(content)
    expect(withoutInsight(content, "nope")).toBe(content)
  })
})

describe("insightJobState", () => {
  it("Given 进行中的本页任务 When 计算 Then active 为该任务", () => {
    const running = job({ uid: "j2", status: "RUNNING" })
    expect(insightJobState([running], "doc", 0)).toEqual({
      active: running,
      failed: null,
      skipped: null
    })
  })

  it("Given 最近一次失败 When 计算 Then failed 为该任务；更早的失败被新的成功覆盖", () => {
    const failed = job({ uid: "j2", status: "FAILED", createdAt: "2026-12-20T02:00:00Z" })
    expect(insightJobState([failed, job({})], "doc", 0).failed).toBe(failed)
    const later = job({ uid: "j3", createdAt: "2026-12-20T03:00:00Z" })
    expect(insightJobState([later, failed], "doc", 0).failed).toBeNull()
  })

  it("Given 成功但跳过本页 When 计算 Then 给出跳过原因", () => {
    const done = job({
      input: { pages: [1] },
      report: { skipped: [{ page: 1, label: "第 2 页", reason: "unchanged" }, "bad"] }
    })
    expect(insightJobState([done], "doc", 1).skipped).toBe("unchanged")
    expect(insightJobState([done], "doc", 0).skipped).toBeNull()
  })

  it("Given 后端报告与结果（InsightRunner 形状）When 取跳过原因 Then 只读 report.skipped，result.skipped 是页数", () => {
    const done = job({
      input: { pages: [0, 2] },
      result: { pages: 0, skipped: 2 },
      report: {
        warnings: ["第 1 页的内容未变，解读未重新生成", "第 3 页的解读已人工修改，未覆盖"],
        skipped: [
          { page: 0, label: "第 1 页", reason: "unchanged" },
          { page: "2", label: "第 3 页", reason: "manual" },
          { page: 1, label: "第 2 页", reason: "later" }
        ]
      }
    })
    expect(insightSkipOf(done, 0)).toBe("unchanged")
    expect(insightSkipOf(done, 2)).toBe("manual")
    expect(insightSkipOf(done, 1)).toBeNull()
    expect(insightSkipOf(job({ report: undefined }), 0)).toBeNull()
    expect(insightJobState([done], "doc", 2).skipped).toBe("manual")
  })

  it("Given 其他文档或其他种类的任务 When 计算 Then 不计入", () => {
    const other = job({ status: "RUNNING", targetDoc: { uid: "x" } as SdocJob["targetDoc"] })
    const transcript = job({ kind: "TRANSCRIPT", status: "RUNNING" })
    expect(insightJobState([other, transcript], "doc", 0).active).toBeNull()
  })
})
