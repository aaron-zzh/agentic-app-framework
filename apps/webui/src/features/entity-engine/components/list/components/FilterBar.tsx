/**
 * FilterBar——筛选组件组
 * @author AaronZZH & Kiro
 *
 * 根据字段类型渲染对应筛选 UI：
 * - select → 下拉选择
 * - relationship → 关系选项（条件字段为 writeKey；声明 dependsOn 时按依赖筛选值联动选项，依赖变化即清空）
 * - text/email → 文本输入（回车确认）
 * - date → 日期输入
 * - number → 数字输入
 */

"use client"

import { type ReactNode, useCallback } from "react"
import { RelationshipPicker } from "@/components/form"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import { entityRegistry } from "@/lib/modules/entity-registry"
import { buildDateRangeFilter, getDateRangeValues } from "../../../lib/date-range-filter"
import {
  dependencyParamValue,
  findDependencyField,
  relationshipOptionParams
} from "../../../lib/relationship-depends-on"
import type { DataFieldDef, EntityDef, FieldDef, RelationshipField } from "../../../types"
import type { FilterCondition } from "./FilterBuilder"
import { filterFieldKey, relationshipFilterField } from "./relationship-filter"
import type { ViewSettings } from "./ViewSettingsSheet"

interface FilterBarProps {
  entity: EntityDef
  filters: FilterCondition[]
  onChange: (filters: FilterCondition[]) => void
  viewSettings?: ViewSettings
  /** 由 Toolbar 提供的筛选栏尾部操作。 */
  trailingAction?: ReactNode
}

export function FilterBar({
  entity,
  filters,
  onChange,
  viewSettings,
  trailingAction
}: FilterBarProps) {
  const fields = getActiveFilterFields(entity, viewSettings)
  // 依赖字段值变化时清空依赖它的关系筛选
  const handleChange = useCallback(
    (next: FilterCondition[]) => onChange(clearChangedDependents(entity.fields, filters, next)),
    [entity.fields, filters, onChange]
  )
  if (!fields.length && !trailingAction) return null

  return (
    <div className="flex flex-wrap items-center gap-2 pt-2">
      {fields.map((field) => (
        <FilterField
          key={field.name}
          field={field}
          entityFields={entity.fields}
          filters={filters}
          onChange={handleChange}
        />
      ))}
      {trailingAction}
    </div>
  )
}

/** 根据字段类型渲染筛选组件 */
function FilterField({
  field,
  entityFields,
  filters,
  onChange
}: {
  field: DataFieldDef
  entityFields: readonly FieldDef[]
  filters: FilterCondition[]
  onChange: (filters: FilterCondition[]) => void
}) {
  const currentFilter = filters.find((filter) => filter.field === field.name)
  const currentValue = currentFilter?.values[0] ?? ""

  const handleChange = useCallback(
    (value: string, operator = "eq") => {
      const without = filters.filter((filter) => filter.field !== field.name)
      if (value) {
        onChange([...without, { field: field.name, operator, values: [value] }])
      } else {
        onChange(without)
      }
    },
    [field.name, filters, onChange]
  )

  const baseClass = "h-9 text-sm w-36"

  // relationship 字段 → 关系选项（按 writeKey 生成 eq 条件）
  if (field.type === "relationship") {
    return (
      <RelationshipFilter
        field={field}
        entityFields={entityFields}
        filters={filters}
        onChange={onChange}
      />
    )
  }

  // select 字段 → 下拉
  if (field.type === "select" && "options" in field) {
    const options =
      (field as unknown as { options?: { value: string; label: string }[] }).options ?? []
    const currentLabel = options.find((option) => option.value === currentValue)?.label
    return (
      <Select value={currentValue} onValueChange={(value) => handleChange(value ?? "")}>
        <SelectTrigger className="h-9 w-36 text-sm">
          <SelectValue placeholder={field.label ?? field.name}>
            {currentLabel ?? field.label ?? field.name}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="">{field.label ?? field.name}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }

  // date 字段 → 可单端提交的日期范围
  if (field.type === "date") {
    return <DateRangeFilter field={field} filters={filters} onChange={onChange} />
  }

  // number 字段 → 数字输入
  if (field.type === "number") {
    return (
      <Input
        type="number"
        className={baseClass}
        placeholder={field.label ?? field.name}
        value={currentValue}
        onChange={(event) => handleChange(event.target.value, "eq")}
      />
    )
  }

  // text/email 等 → 文本输入
  return (
    <Input
      type="text"
      className={baseClass}
      placeholder={field.label ?? field.name}
      value={currentValue}
      onChange={(event) => handleChange(event.target.value, "contains")}
    />
  )
}

/** 日期快捷筛选：未填一端时使用单边比较，避免构造不完整的 between 条件。 */
function DateRangeFilter({
  field,
  filters,
  onChange
}: {
  field: Extract<DataFieldDef, { type: "date" }>
  filters: FilterCondition[]
  onChange: (filters: FilterCondition[]) => void
}) {
  const currentFilter = filters.find((filter) => filter.field === field.name)
  const { start: startValue, end: endValue } = getDateRangeValues(currentFilter)
  const fieldLabel = field.label ?? field.name

  const handleRangeChange = useCallback(
    (start: string, end: string) => {
      const without = filters.filter((filter) => filter.field !== field.name)
      const condition = buildDateRangeFilter(field.name, start, end)
      onChange(condition ? [...without, condition] : without)
    },
    [field.name, filters, onChange]
  )

  return (
    <div className="flex items-center gap-1">
      <Input
        aria-label={`${fieldLabel}起始日期`}
        type="date"
        className="h-9 w-36 text-sm"
        value={startValue}
        onChange={(event) => handleRangeChange(event.target.value, endValue)}
      />
      <span className="text-muted-foreground text-xs">至</span>
      <Input
        aria-label={`${fieldLabel}结束日期`}
        type="date"
        className="h-9 w-36 text-sm"
        value={endValue}
        onChange={(event) => handleRangeChange(startValue, event.target.value)}
      />
    </div>
  )
}

/** 关系字段筛选：选项来自目标资源选项接口，条件字段为 writeKey（未声明时为字段名）。 */
function RelationshipFilter({
  field,
  entityFields,
  filters,
  onChange
}: {
  field: RelationshipField
  entityFields: readonly FieldDef[]
  filters: FilterCondition[]
  onChange: (filters: FilterCondition[]) => void
}) {
  const filterField = relationshipFilterField(field)
  const currentValue = filters.find((filter) => filter.field === filterField)?.values[0] ?? ""
  const target = entityRegistry.requireResource(field.relationTo)
  const dependencyValue = field.dependsOn
    ? filterValue(filters, dependencyFilterKey(entityFields, field.dependsOn.field))
    : undefined

  const handleChange = useCallback(
    (value: string | string[]) => {
      const id = Array.isArray(value) ? (value[0] ?? "") : value
      const without = filters.filter((filter) => filter.field !== filterField)
      onChange(id ? [...without, { field: filterField, operator: "eq", values: [id] }] : without)
    },
    [filterField, filters, onChange]
  )

  return (
    <div className="w-44">
      <RelationshipPicker
        name={field.name}
        value={currentValue}
        onChange={handleChange}
        field={field}
        placeholder={field.label ?? field.name}
        displayField={field.displayField}
        searchEndpoint={`${target.apiPath}/_options`}
        optionParams={relationshipOptionParams(field, dependencyValue)}
        clearable
      />
    </div>
  )
}

/** 依赖字段在筛选条件中的键：关系字段取 writeKey，未找到字段时按原样使用。 */
function dependencyFilterKey(fields: readonly FieldDef[], key: string): string {
  const dependency = findDependencyField(fields, key)
  return dependency ? filterFieldKey(dependency) : key
}

/** 读取筛选条件中某字段的首个值；空值返回 undefined。 */
function filterValue(filters: FilterCondition[], key: string): string | undefined {
  return dependencyParamValue(filters.find((filter) => filter.field === key)?.values[0])
}

/** 依赖值发生变化的关系筛选被移除；循环处理多级依赖。 */
function clearChangedDependents(
  fields: readonly FieldDef[],
  previous: FilterCondition[],
  next: FilterCondition[]
): FilterCondition[] {
  const dependents = fields.filter(
    (field): field is RelationshipField => field.type === "relationship" && !!field.dependsOn
  )
  let result = next
  let removed = true
  while (removed) {
    removed = false
    for (const field of dependents) {
      if (!field.dependsOn) continue
      const ownKey = relationshipFilterField(field)
      if (!result.some((filter) => filter.field === ownKey)) continue
      const key = dependencyFilterKey(fields, field.dependsOn.field)
      if (filterValue(previous, key) === filterValue(result, key)) continue
      result = result.filter((filter) => filter.field !== ownKey)
      removed = true
    }
  }
  return result
}

/** 获取当前激活的筛选字段。 */
function getActiveFilterFields(entity: EntityDef, viewSettings?: ViewSettings): DataFieldDef[] {
  const allFields = entity.fields.filter((field): field is DataFieldDef => "name" in field)
  const fieldNames =
    viewSettings?.filterFields !== undefined
      ? viewSettings.filterFields
      : (entity.listView.filterFields ?? [])

  return fieldNames
    .map((name) =>
      allFields.find(
        (field) =>
          field.name === name ||
          (field.type === "relationship" && relationshipFilterField(field) === name)
      )
    )
    .filter((field): field is DataFieldDef => !!field)
}
