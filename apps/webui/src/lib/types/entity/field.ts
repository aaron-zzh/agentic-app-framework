/**
 * 字段定义类型——联合类型按 type 区分各字段类型
 * @author AaronZZH & Kiro
 */

import type { ComponentType } from "react"

import type { CellProps, FieldProps } from "./props"

/** 所有字段类型共享的基础属性 */
interface BaseFieldDef {
  name: string
  label?: string
  required?: boolean
  hidden?: boolean
  readOnly?: boolean
  /** 指定字段显示的表单模式。 */
  displayModes?: ("create" | "edit")[]
  /** 指定角色之一才显示该字段；仅控制前端展示，不能替代服务端授权。 */
  visibleRoles?: string[]
  defaultValue?: unknown
  placeholder?: string
  description?: string
  /** 在两列表单网格中占满整行；缺省占一列 */
  colSpan?: "full"
  /** 条件可见性表达式 */
  visibleWhen?: string
  /** visibleWhen 为假时以 null 提交该字段（未声明时隐藏字段按原值提交） */
  clearWhenHidden?: boolean
  /** 条件只读表达式 */
  readOnlyWhen?: string
  /** 条件必填表达式 */
  requiredWhen?: string
  /** 排除该字段不纳入 AI 感知上下文 */
  aiExclude?: boolean
  /** 字段级组件覆盖 */
  components?: {
    Field?: ComponentType<FieldProps>
    Cell?: ComponentType<CellProps>
  }
}

/** 字段定义联合类型 */
export type FieldDef =
  | TextField
  | TextareaField
  | NumberField
  | EmailField
  | DateField
  | CheckboxField
  | SelectField
  | RelationshipField
  | RecordReferenceField
  | RichTextField
  | JsonField
  | CodeField
  | UploadField
  | SwitchField
  | TagsField
  | MoneyField
  | QuantityField
  | FormulaField
  | SignatureField
  | CascaderField
  | SubtableField
  | GroupField
  | TabsField
  | RowField

// —— 数据字段 ——

export interface TextField extends BaseFieldDef {
  type: "text"
  maxLength?: number
  minLength?: number
}

export interface TextareaField extends BaseFieldDef {
  type: "textarea"
  maxLength?: number
  rows?: number
}

export interface NumberField extends BaseFieldDef {
  type: "number"
  min?: number
  max?: number
  step?: number
}

export interface EmailField extends BaseFieldDef {
  type: "email"
}

export interface DateField extends BaseFieldDef {
  type: "date"
  includeTime?: boolean
}

export interface CheckboxField extends BaseFieldDef {
  type: "checkbox"
}

export interface SelectField extends BaseFieldDef {
  type: "select"
  /**
   * 静态选项。与 dictType 二选一：
   * - 未配 dictType 时必须提供 options（编译期已知的固定枚举）
   * - 配了 dictType 时可留空，由 useResolvedEntity 在运行时从字典物化填充
   */
  options?: SelectOption[]
  /** 字典类型编码（见 @/lib/constants/dict-type），配置后 options 由字典动态物化，见 useResolvedEntity */
  dictType?: string
  multiple?: boolean
}

export interface SelectOption {
  label: string
  value: string
  color?: string
  icon?: string
}

export interface RelationshipField extends BaseFieldDef {
  type: "relationship"
  /** 目标实体的受信任资源标识。 */
  relationTo: string
  /** 关联展示字段写入 DTO 时使用的 ID 字段名。 */
  writeKey?: string
  /** 一对多 */
  hasMany?: boolean
  /** 目标实体用于展示的字段 */
  displayField?: string
  /** 在父表单内嵌套编辑（子表模式） */
  inline?: boolean
  /** 编辑时从选项中去掉当前记录（自引用关系使用；新建时无效果） */
  excludeSelf?: boolean
  /** 选项请求附加的查询参数（如 { operation: "UPDATE" } 只列可写记录，需目标资源选项接口支持） */
  optionParams?: Record<string, string>
  /**
   * 选项依赖同一表单或筛选栏中另一字段的当前值：field 为依赖字段的 name 或 writeKey，
   * 其值作为选项请求参数 param 传给后端（与 optionParams 合并）；依赖值为空时不加该参数，
   * 依赖值变化时清空当前选择。
   */
  dependsOn?: RelationshipDependsOn
}

/** 关系字段选项依赖声明。 */
export interface RelationshipDependsOn {
  /** 依赖字段的 name 或 writeKey */
  field: string
  /** 写入选项请求的查询参数名 */
  param: string
}

export interface RecordReferenceField extends BaseFieldDef {
  type: "recordReference"
  /** 引用对象写入 DTO 时使用的字段名。 */
  writeKey: string
  /** 引用 ID 的序列化类型，默认 string。 */
  idValueType?: "number" | "string"
  /** 允许引用的实体 slug 白名单。 */
  allowedEntitySlugs?: string[]
  /** 禁止引用的实体 slug 黑名单；优先级高于白名单。 */
  excludeEntitySlugs?: string[]
}

export interface RichTextField extends BaseFieldDef {
  type: "richText"
  /** 启用 Yjs 实时协同 */
  collaboration?: boolean
}

export interface JsonField extends BaseFieldDef {
  type: "json"
  /** 显示"从文件导入"按钮：浏览器端读取本地 JSON 文件内容填入编辑器，随表单保存（不上传文件） */
  importFile?: JsonImportFileOptions
  /** 编辑器高度（像素），缺省 240 */
  height?: number
  /**
   * 提交形态：`object` 回写解析后的对象/数组，`string` 回写 JSON 文本。
   * 未声明时按记录初始值推断，新建（初始为空）时按文本提交；后端 DTO 为对象/数组类型的字段须声明 `object`。
   */
  valueType?: "object" | "string"
}

/** json 字段文件导入配置。 */
export interface JsonImportFileOptions {
  /** 文件选择框的 accept，缺省 ".json,application/json" */
  accept?: string
}

export interface CodeField extends BaseFieldDef {
  type: "code"
  language?: string
}

export interface UploadField extends BaseFieldDef {
  type: "upload"
  accept?: string
  /** 单文件大小上限（字节） */
  maxSize?: number
  multiple?: boolean
  /** 专用上传端点（multipart）；指定时跳过 OSS 直传，未指定走通用文件上传 */
  uploadEndpoint?: string
  /** 提交时写入 DTO 的字段名，值为上传结果 fileId；未指定时按字段名提交文件 URL */
  writeKey?: string
}

export interface SwitchField extends BaseFieldDef {
  type: "switch"
}

/** 标签字段：值为字符串数组，回车或逗号添加、点 × 删除；去重并去掉首尾空白。 */
export interface TagsField extends BaseFieldDef {
  type: "tags"
  /** 标签个数上限 */
  maxItems?: number
  /** 单个标签长度上限 */
  maxLength?: number
}

export interface MoneyField extends BaseFieldDef {
  type: "money"
  currencies: string[]
  defaultCurrency: string
  showConverted?: boolean
  convertTo?: string
}

export interface QuantityField extends BaseFieldDef {
  type: "quantity"
  units: string[]
  defaultUnit: string
  showConverted?: boolean
  convertTo?: string
}

export interface FormulaField extends BaseFieldDef {
  type: "formula"
  expression: string
  resultType: "number" | "text" | "date"
  precision?: number
  displayFormat?: string
}

export interface SignatureField extends BaseFieldDef {
  type: "signature"
  width?: number
  height?: number
}

export interface CascaderField extends BaseFieldDef {
  type: "cascader"
  /** 每级 relationTo 均为规范化的命名空间资源标识。 */
  levels: { relationTo: string; label: string; dependsOn?: string }[]
}

export interface SubtableField extends BaseFieldDef {
  type: "subtable"
  childEntity: string
  columns: string[]
  minRows?: number
  maxRows?: number
  summary?: { field: string; aggregation: "sum" | "avg" | "count"; label?: string }[]
  sortable?: boolean
  defaultRow?: Record<string, unknown>
}

// —— 布局字段 ——

export interface GroupField {
  type: "group"
  label: string
  fields: FieldDef[]
  collapsible?: boolean
  defaultCollapsed?: boolean
}

export interface TabsField {
  type: "tabs"
  tabs: { label: string; fields: FieldDef[] }[]
}

export interface RowField {
  type: "row"
  fields: (FieldDef & { width?: string })[]
}
