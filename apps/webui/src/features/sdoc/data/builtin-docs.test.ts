/**
 * 内置文档与代码的一致性：后端 resources/sdoc/builtin/ 的 Markdown 是内置文档的唯一来源，
 * 但组件、模块的 props 与类型、视图的 schema 是代码契约，以组件与内容旁的 zod 为准。
 * 这里比对 Markdown `json content` 代码块中的这些 schema 与 zod 生成的结果，不一致即失败：改了 zod 要同步改 Markdown。
 * 前端 data/ 冻结后仍作 zod → schema 的对照表；data/ 删除时改为直接按键引用各 zod 文件。
 *
 * @author AaronZZH & Kiro
 */

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { propsSchema } from "../sense-ui/core/schema"
import { saveStatusPropsSchema } from "../sense-ui/widgets/save-status.schema"
import { SDOC_MODULE_DOCS } from "./module-defs"
import { PRESENTATION_VIEW_DOCS } from "./presentation"
import { SDOC_TYPE_DOCS } from "./types"
import { SDOC_WIDGET_DOCS } from "./widget-defs"

/** data/ 冻结后新增、只在 Markdown 中定义的组件：组件文档 uid → 属性 zod */
const MD_ONLY_WIDGETS = [
  {
    uid: "0193f000-0000-7000-8000-00000000e014",
    title: "保存状态",
    content: { props: propsSchema(saveStatusPropsSchema) }
  }
]

const BUILTIN_DIR = join(
  import.meta.dirname,
  "../../../../../service/aaf-api/src/main/resources/sdoc/builtin"
)

interface BuiltinDoc {
  file: string
  uid: string
  content: Record<string, unknown>
}

function readFolder(folder: string): Map<string, BuiltinDoc> {
  const docs = new Map<string, BuiltinDoc>()
  const dir = join(BUILTIN_DIR, folder)
  for (const name of readdirSync(dir).filter((item) => item.endsWith(".md"))) {
    const text = readFileSync(join(dir, name), "utf8").replace(/\r\n/g, "\n")
    const uid = /^uid:\s*(\S+)$/m.exec(text)?.[1]
    const block = /```json content\n([\s\S]*?)\n```/.exec(text)?.[1]
    if (!uid || !block) throw new Error(`${folder}/${name} 缺少 uid 或 json content 代码块`)
    docs.set(uid, { file: `${folder}/${name}`, uid, content: JSON.parse(block) })
  }
  return docs
}

function record(value: unknown): Record<string, unknown> {
  return (value ?? {}) as Record<string, unknown>
}

/** 每份代码中的定义：Markdown 里要有同 uid 的文档，且 schema 字段与 zod 生成的结果相同 */
function expectSchemasMatch(
  folder: string,
  docs: { uid: string; title: string; content?: unknown }[],
  fields: string[]
) {
  const builtin = readFolder(folder)
  for (const doc of docs) {
    const md = builtin.get(doc.uid)
    expect(md, `缺少内置文档：${folder}/（${doc.title}，${doc.uid}）`).toBeDefined()
    for (const field of fields) {
      expect(md?.content[field], `${md?.file} 的 ${field} 与 zod 不一致`).toEqual(
        record(doc.content)[field]
      )
    }
  }
}

describe("内置文档与 zod 一致", () => {
  it("组件的 props", () =>
    expectSchemasMatch("widgets", [...SDOC_WIDGET_DOCS, ...MD_ONLY_WIDGETS], ["props"]))
  it("模块的 props", () => expectSchemasMatch("modules", SDOC_MODULE_DOCS, ["props"]))
  it("类型的内容与视图层 schema", () =>
    expectSchemasMatch("types", SDOC_TYPE_DOCS, ["contentSchema", "layoutsSchema"]))
  it("视图定义的视图数据 schema", () =>
    expectSchemasMatch("views", PRESENTATION_VIEW_DOCS, ["layoutSchema"]))
})
