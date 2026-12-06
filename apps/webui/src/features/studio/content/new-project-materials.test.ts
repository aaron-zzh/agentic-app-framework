/**
 * 新建项目资料来源纯函数单元测试。
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import {
  autoFillTriggerKey,
  buildLauncherDocuments,
  buildMaterialsInstructionLine,
  decideSubmitAutoFill,
  deriveProjectNameFromDescription,
  hasAnyMaterialSource,
  hashText,
  hasStructuredMaterials,
  materialSourceKey,
  pickDefaultStyleSnippetId,
  resolveCreatedDocumentSlot,
  visibleStyleSnippets
} from "./new-project-materials"

const NO_SOURCES = { documentVersionIds: [], documentIds: [] }

describe("资料来源判断", () => {
  it("Given 无品牌无文档 When 判断 Then 仅非空简介算作资料来源", () => {
    expect(hasStructuredMaterials(NO_SOURCES)).toBe(false)
    expect(hasAnyMaterialSource(NO_SOURCES, "   ")).toBe(false)
    expect(hasAnyMaterialSource(NO_SOURCES, "一句话介绍")).toBe(true)
  })

  it("Given 只有文档 When 判断 Then 视为结构化资料", () => {
    expect(hasStructuredMaterials({ documentVersionIds: [3], documentIds: [] })).toBe(true)
    expect(hasStructuredMaterials({ documentVersionIds: [], documentIds: [7] })).toBe(true)
    expect(hasStructuredMaterials({ ...NO_SOURCES, brandProfileVersionId: 1 })).toBe(true)
  })
})

describe("materialSourceKey", () => {
  it("Given 文档选择顺序不同 When 计算 key Then key 相同", () => {
    const left = materialSourceKey({ blueprintId: 1, documentVersionIds: [3, 1], documentIds: [9] })
    const right = materialSourceKey({
      blueprintId: 1,
      documentVersionIds: [1, 3],
      documentIds: [9]
    })
    expect(left).toBe(right)
  })

  it("Given 模板、品牌或文档变化 When 计算 key Then key 不同", () => {
    const base = materialSourceKey({ blueprintId: 1, documentVersionIds: [1], documentIds: [] })
    expect(
      materialSourceKey({ blueprintId: 2, documentVersionIds: [1], documentIds: [] })
    ).not.toBe(base)
    expect(
      materialSourceKey({
        blueprintId: 1,
        brandProfileVersionId: 5,
        documentVersionIds: [1],
        documentIds: []
      })
    ).not.toBe(base)
    expect(
      materialSourceKey({ blueprintId: 1, documentVersionIds: [], documentIds: [1] })
    ).not.toBe(base)
  })
})

describe("autoFillTriggerKey", () => {
  const base = { blueprintId: 1, documentVersionIds: [], documentIds: [] }

  it("Given 无任何资料 When 计算 Then 返回 null 不触发", () => {
    expect(autoFillTriggerKey({ ...base, description: undefined })).toBeNull()
    expect(autoFillTriggerKey({ ...base, description: "   " })).toBeNull()
  })

  it("Given 只有简介 When 简介内容变化 Then key 变化；首尾空白不影响", () => {
    const first = autoFillTriggerKey({ ...base, description: "春季新品" })
    expect(first).not.toBeNull()
    expect(autoFillTriggerKey({ ...base, description: "  春季新品\n" })).toBe(first)
    expect(autoFillTriggerKey({ ...base, description: "春季新品推广" })).not.toBe(first)
  })

  it("Given 品牌或文档变化 When 简介相同 Then key 变化；文档顺序不影响", () => {
    const withDocs = autoFillTriggerKey({ ...base, documentVersionIds: [2, 1], description: "a" })
    expect(autoFillTriggerKey({ ...base, documentVersionIds: [1, 2], description: "a" })).toBe(
      withDocs
    )
    expect(
      autoFillTriggerKey({
        ...base,
        brandProfileVersionId: 9,
        documentVersionIds: [1, 2],
        description: "a"
      })
    ).not.toBe(withDocs)
  })

  it("Given 只有品牌 When 计算 Then 返回非空 key", () => {
    expect(
      autoFillTriggerKey({ ...base, brandProfileVersionId: 3, description: "" })
    ).not.toBeNull()
  })

  it("Given 相同文本 When 哈希 Then 结果稳定且为 8 位十六进制", () => {
    expect(hashText("abc")).toBe(hashText("abc"))
    expect(hashText("abc")).toMatch(/^[0-9a-f]{8}$/)
    expect(hashText("abc")).not.toBe(hashText("abd"))
  })
})

describe("decideSubmitAutoFill", () => {
  const base = {
    missingRequiredKeys: ["background"],
    fillableKeys: ["background"],
    hasAnySource: true,
    autoFillRunning: false,
    filledForCurrentSources: false
  }

  it("Given 必填齐全或无资料 When 提交 Then 直接提交", () => {
    expect(decideSubmitAutoFill({ ...base, missingRequiredKeys: [] })).toEqual({ kind: "submit" })
    expect(decideSubmitAutoFill({ ...base, hasAnySource: false })).toEqual({ kind: "submit" })
  })

  it("Given 补全进行中 When 提交 Then 等待补全完成", () => {
    expect(decideSubmitAutoFill({ ...base, autoFillRunning: true })).toEqual({ kind: "wait" })
  })

  it("Given 有资料且缺失项可补全 When 提交 Then 先自动补全", () => {
    expect(decideSubmitAutoFill(base)).toEqual({ kind: "autofill" })
  })

  it("Given 已补全过或缺失项不可补全 When 提交 Then 返回缺失字段", () => {
    expect(decideSubmitAutoFill({ ...base, filledForCurrentSources: true })).toEqual({
      kind: "missing",
      keys: ["background"]
    })
    expect(decideSubmitAutoFill({ ...base, fillableKeys: [] })).toEqual({
      kind: "missing",
      keys: ["background"]
    })
  })
})

describe("buildMaterialsInstructionLine", () => {
  it("Given 品牌与文档同时存在 When 拼装 Then 写在一次 read_content_materials 调用里", () => {
    const line = buildMaterialsInstructionLine({
      brandProfileVersionId: 8,
      documentVersionIds: [11, 12],
      documentIds: [30]
    })
    expect(line).toContain(
      "read_content_materials（brandProfileVersionId=8，documentVersionIds=[11,12]，documentIds=[30]）"
    )
    expect(line.match(/read_content_materials/g)).toHaveLength(1)
  })

  it("Given 只有 brief When 拼装 Then 只给出 documentIds", () => {
    const line = buildMaterialsInstructionLine({ documentVersionIds: [], documentIds: [30] })
    expect(line).toContain("documentIds=[30]")
    expect(line).not.toContain("documentVersionIds")
    expect(line).not.toContain("brandProfileVersionId")
  })

  it("Given 无品牌无文档 When 拼装 Then 只依据项目简介且不得虚构", () => {
    const line = buildMaterialsInstructionLine(NO_SOURCES)
    expect(line).toContain("只依据项目简介")
    expect(line).toContain("不得虚构")
    expect(line).not.toContain("read_content_materials")
  })
})

describe("deriveProjectNameFromDescription", () => {
  it("Given 多行简介 When 派生 Then 取首个非空行", () => {
    expect(deriveProjectNameFromDescription("\n  春季新品推广  \n第二行")).toBe("春季新品推广")
  })

  it("Given 超长首行 When 派生 Then 截取 30 个字符", () => {
    const derived = deriveProjectNameFromDescription("一".repeat(40))
    expect(Array.from(derived)).toHaveLength(30)
  })

  it("Given 空简介 When 派生 Then 返回空串", () => {
    expect(deriveProjectNameFromDescription(undefined)).toBe("")
    expect(deriveProjectNameFromDescription("  \n ")).toBe("")
  })
})

describe("visibleStyleSnippets", () => {
  const snippets = [
    { id: 5, projectTypeCode: "service_promo", builtin: false, builtinCode: null },
    { id: 1, projectTypeCode: null, builtin: true, builtinCode: "cinematic-lighting" },
    { id: 2, projectTypeCode: "short_video", builtin: true, builtinCode: "video-a" },
    { id: 3, projectTypeCode: "service_promo", builtin: true, builtinCode: "promo-a" },
    { id: 4, projectTypeCode: undefined, builtin: false, builtinCode: null }
  ]

  it("Given 共享与多类型片段 When 过滤 Then 保留共享与当前类型，按同类型、内置、id 排序", () => {
    expect(visibleStyleSnippets(snippets, "service_promo").map((snippet) => snippet.id)).toEqual([
      3, 5, 1, 4
    ])
  })

  it("Given 未选类型 When 过滤 Then 只保留共享片段", () => {
    expect(visibleStyleSnippets(snippets, "").map((snippet) => snippet.id)).toEqual([1, 4])
  })
})

describe("pickDefaultStyleSnippetId", () => {
  const snippets = [
    { id: 1, projectTypeCode: null, builtin: true, builtinCode: "cinematic-lighting" },
    { id: 2, projectTypeCode: null, builtin: true, builtinCode: "promo-dark-tech-purple" },
    { id: 3, projectTypeCode: null, builtin: false, builtinCode: null }
  ]

  it("Given 下拉声明内置编码 When 选择 Then 返回命中片段的 id", () => {
    expect(pickDefaultStyleSnippetId(snippets, "promo-dark-tech-purple")).toBe(2)
  })

  it("Given 编码未命中或未声明 When 选择 Then 返回 undefined（不使用风格）", () => {
    expect(pickDefaultStyleSnippetId(snippets, "missing")).toBeUndefined()
    expect(pickDefaultStyleSnippetId(snippets, undefined)).toBeUndefined()
    expect(pickDefaultStyleSnippetId(snippets, "")).toBeUndefined()
  })
})

describe("resolveCreatedDocumentSlot", () => {
  it("Given brief 可用 When 新建资料 Then 作为 brief", () => {
    expect(
      resolveCreatedDocumentSlot({
        briefAvailable: true,
        referencesAvailable: true,
        createdVersionId: 5
      })
    ).toBe("brief")
  })

  it("Given brief 不可用且有版本 id When 新建资料 Then 作为 references", () => {
    expect(
      resolveCreatedDocumentSlot({
        briefAvailable: false,
        referencesAvailable: true,
        createdVersionId: 5
      })
    ).toBe("references")
  })

  it("Given brief 不可用且无版本 id When 新建资料 Then 无可用槽位", () => {
    expect(
      resolveCreatedDocumentSlot({
        briefAvailable: false,
        referencesAvailable: true,
        createdVersionId: null
      })
    ).toBeNull()
    expect(
      resolveCreatedDocumentSlot({
        briefAvailable: false,
        referencesAvailable: false,
        createdVersionId: 5
      })
    ).toBeNull()
  })
})

describe("buildLauncherDocuments", () => {
  it("Given brief 与多份 references When 组装 Then brief 传 documentId、references 传 documentVersionId", () => {
    expect(
      buildLauncherDocuments({
        referenceFieldKey: "references",
        referenceMaxCount: 10,
        referenceVersionIds: [11, 12],
        briefFieldKey: "brief",
        briefDocumentId: 30
      })
    ).toEqual([
      { fieldKey: "brief", documentId: 30 },
      { fieldKey: "references", documentVersionId: 11 },
      { fieldKey: "references", documentVersionId: 12 }
    ])
  })

  it("Given references 超出上限 When 组装 Then 按上限截断", () => {
    expect(
      buildLauncherDocuments({
        referenceFieldKey: "references",
        referenceMaxCount: 1,
        referenceVersionIds: [11, 12]
      })
    ).toEqual([{ fieldKey: "references", documentVersionId: 11 }])
  })

  it("Given 模板未声明对应规格 When 组装 Then 不提交该类文档", () => {
    expect(
      buildLauncherDocuments({
        referenceMaxCount: 10,
        referenceVersionIds: [11],
        briefDocumentId: 30
      })
    ).toEqual([])
  })
})
