/**
 * 基础语义组件 sense.value（原子）：一行「说明 + 值」，值为空时显示 empty。属性见 value.schema.ts。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import type { WidgetComponentProps } from "../../runtime/widget-registry"
import { useWidgetProps } from "../use-widget-props"
import { valuePropsSchema } from "./value.schema"

export function ValueWidget({ props }: WidgetComponentProps) {
  const parsed = useWidgetProps("sense.value", valuePropsSchema, props)
  if (!parsed) return null
  const { label, value, empty } = parsed
  const isEmpty = value === null || value === undefined || value === ""
  return (
    <div className="flex items-baseline justify-between gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold">{isEmpty ? empty : String(value)}</span>
    </div>
  )
}
