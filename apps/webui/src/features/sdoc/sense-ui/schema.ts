/**
 * 定义文档的 schema 工具：组件与模块的属性以 zod 为源头，经 z.toJSONSchema 生成 JSON Schema（draft 2020-12），
 * 写进组件定义与模块定义文档，写法与 A2UI catalog 的组件属性一致。建 @aaf/sense-ui 包后随 core 迁入，
 * 生成的 JSON 放 catalog/，供后端校验与助理工具使用。
 *
 * @example
 * const props = z.object({ source: docRef("导航文档的 uid") })
 * propsSchema(props) // → { type: "object", properties: { source: { type: "string", format: "doc-ref", … } }, required: ["source"] }
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import type { JsonSchema } from "../runtime/structure"

/** 文档 uid：JSON Schema 中为 string，format 为 doc-ref */
export function docRef(description: string) {
  return z.string().meta({ format: "doc-ref", description })
}

/**
 * 属性 schema → JSON Schema。按输入形状生成：带默认值的属性不进 required，与「不写即用默认值」一致。
 */
export function propsSchema(schema: z.ZodObject): JsonSchema {
  return z.toJSONSchema(schema, { io: "input" }) as JsonSchema
}

/**
 * 文档内容 schema → JSON Schema：业务类型的内容层或视图层形状，写进类型文档。
 * 自定义校验（z.custom）无法用 JSON Schema 表达，生成为不限类型。
 */
export function contentSchema(schema: z.ZodType): JsonSchema {
  return z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as JsonSchema
}

/** zod 校验失败时的说明：字段路径 + 原因，多条用分号连接 */
export function issueText(error: z.ZodError): string {
  return error.issues.map((item) => `${item.path.join(".") || "(根)"}：${item.message}`).join("；")
}
