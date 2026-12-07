/**
 * 关系字段筛选键——筛选条件使用后端 DTO 的关联 ID 字段（writeKey），未声明时用字段名
 * @author AaronZZH & Kiro
 *
 * @example
 * ```ts
 * relationshipFilterField({ type: "relationship", name: "parent", writeKey: "parentId", relationTo: "x" })
 * // => "parentId"
 * ```
 */

import type { DataFieldDef, RelationshipField } from "../../../types"

/** 关系字段的筛选条件字段名。 */
export function relationshipFilterField(field: RelationshipField): string {
  return field.writeKey ?? field.name
}

/** 任意数据字段的筛选条件字段名；关系字段取 writeKey。 */
export function filterFieldKey(field: DataFieldDef): string {
  return field.type === "relationship" ? relationshipFilterField(field) : field.name
}
