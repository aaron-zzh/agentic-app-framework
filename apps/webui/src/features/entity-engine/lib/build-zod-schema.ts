/**
 * buildZodSchema——根据 FieldDef[] 自动生成 Zod 校验 schema
 * @author AaronZZH & Kiro
 *
 * 用法：
 * ```ts
 * const schema = buildZodSchema(entity.fields)
 * const form = useForm({ resolver: zodResolver(schema) })
 * ```
 */

import { z } from "zod"

import type { DataFieldDef, FieldDef } from "../types"
import { isValidJsonText } from "./json-field-value"

/** 根据字段定义数组生成 Zod object schema */
export function buildZodSchema(fields: FieldDef[]): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const shape: Record<string, z.ZodTypeAny> = {}

  for (const field of fields) {
    // 跳过布局字段
    if (field.type === "group" || field.type === "tabs" || field.type === "row") continue

    const dataField = field as DataFieldDef
    // 只读字段仅展示、不由用户输入，不参与校验（否则其 null 值会让提交静默失败）
    if (dataField.readOnly) continue
    shape[dataField.name] = buildFieldSchema(dataField)
  }

  return z.object(shape)
}

/** 根据单个字段定义生成对应的 Zod schema */
function buildFieldSchema(field: DataFieldDef): z.ZodTypeAny {
  const base = buildBaseSchema(field)
  // 非必填字段允许服务端返回的 null（如未设置的挂载节点、描述）
  if (!field.required) return base.nullable().optional()

  const required = z.union([base, z.undefined()]).refine((value) => value !== undefined, {
    message: `${field.label ?? field.name}不能为空`
  })

  return z.preprocess(normalizeRequiredValue, required)
}

function normalizeRequiredValue(value: unknown): unknown {
  if (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === "number" && Number.isNaN(value))
  ) {
    return undefined
  }
  return value
}

function buildBaseSchema(field: DataFieldDef): z.ZodTypeAny {
  switch (field.type) {
    case "email":
      return z.string().email({ message: "邮箱格式无效" })
    case "text": {
      let s = z.string()
      if (field.minLength) s = s.min(field.minLength)
      if (field.maxLength) s = s.max(field.maxLength)
      return s
    }
    case "textarea":
      return field.maxLength ? z.string().max(field.maxLength) : z.string()
    case "richText":
    case "code":
    case "date":
      return z.string()
    case "json":
      // 字符串契约须为合法 JSON；对象/数组契约由编辑器解析后回写
      return z.unknown().refine((value) => typeof value !== "string" || isValidJsonText(value), {
        message: "JSON 格式无效"
      })
    case "tags": {
      // 未填写时服务端可能返回 null
      let s = z.array(z.string())
      if (field.maxItems) s = s.max(field.maxItems)
      return s.nullable()
    }
    case "number": {
      let s = z.number()
      if (field.min !== undefined) s = s.min(field.min)
      if (field.max !== undefined) s = s.max(field.max)
      return s
    }
    case "checkbox":
      return z.boolean()
    case "select":
      // 空 options 场景（dictType 动态加载尚未返回，或字典本身为空）回退为 z.string()
      if (field.options && field.options.length > 0) {
        const [first, ...rest] = field.options.map((o) => o.value)
        const values: [string, ...string[]] = [first, ...rest]
        return field.multiple ? z.array(z.enum(values)) : z.enum(values)
      }
      return field.multiple ? z.array(z.string()) : z.string()
    case "relationship": {
      const relationId = z.union([z.string(), z.number()])
      const relationValue = z.union([relationId, z.object({ id: relationId }).passthrough()])
      // 未关联时服务端返回 null，清空后同样以 null 提交
      return field.hasMany ? z.array(relationValue).nullable() : relationValue.nullable()
    }
    case "upload": {
      if (!field.writeKey) return field.multiple ? z.array(z.string()) : z.string()
      // writeKey 模式：值为上传结果对象（含 fileId）或已有 fileId；空串表示未选择
      const fileId = z.union([z.number(), z.string()])
      const fileValue = z.union([fileId, z.object({ fileId }).passthrough()])
      return field.multiple ? z.array(fileValue).nullable() : fileValue.nullable()
    }
    default:
      return z.unknown()
  }
}
