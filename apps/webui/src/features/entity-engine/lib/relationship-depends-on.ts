/**
 * 关系字段选项依赖（dependsOn）——解析依赖字段、规整依赖值并与 optionParams 合并
 * @author AaronZZH & Kiro
 *
 * 表单与列表筛选栏共用：依赖字段按 name 或 writeKey 查找；依赖值为空时不加查询参数。
 *
 * @example
 * ```ts
 * const field: RelationshipField = {
 *   type: "relationship",
 *   name: "entityTypeId",
 *   relationTo: "knowledge.knowledge-entity-type",
 *   dependsOn: { field: "knowledgeBaseId", param: "knowledgeBaseId" }
 * }
 * relationshipOptionParams(field, dependencyParamValue({ id: 7, label: "默认库" }))
 * // => { knowledgeBaseId: "7" }
 * ```
 */

import type { DataFieldDef, FieldDef, RelationshipField } from "../types"

/** 按 name 或 writeKey 在字段列表中查找依赖字段（仅数据字段）。 */
export function findDependencyField(
  fields: readonly FieldDef[],
  key: string
): DataFieldDef | undefined {
  const dataFields = fields.filter(
    (field): field is DataFieldDef =>
      field.type !== "group" && field.type !== "tabs" && field.type !== "row"
  )
  return (
    dataFields.find((field) => field.name === key) ??
    dataFields.find((field) => "writeKey" in field && field.writeKey === key)
  )
}

/** 把依赖字段当前值规整为查询参数值；关系值取 id，多值取首个，空值返回 undefined。 */
export function dependencyParamValue(value: unknown): string | undefined {
  const single = Array.isArray(value) ? value[0] : value
  const raw =
    typeof single === "object" && single !== null && "id" in single
      ? (single as { id: unknown }).id
      : single
  if (typeof raw === "string") return raw.trim() || undefined
  if (typeof raw === "number" || typeof raw === "boolean") return String(raw)
  return undefined
}

/** 合并固定 optionParams 与依赖参数；无依赖值时原样返回 optionParams。 */
export function relationshipOptionParams(
  field: RelationshipField,
  dependencyValue: string | undefined
): Record<string, string> | undefined {
  if (!field.dependsOn || !dependencyValue) return field.optionParams
  return { ...field.optionParams, [field.dependsOn.param]: dependencyValue }
}
