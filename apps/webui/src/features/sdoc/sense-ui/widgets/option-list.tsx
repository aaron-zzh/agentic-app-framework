/**
 * 基础语义组件 sense.option-list（原子）：单选列表，点选发出 select（值为所选 value，再点一次为 null）。
 * 属性见 option-list.schema.ts；选项与选中值都由文档绑定，组件不持有状态。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { cn } from "@/lib/utils"
import type { WidgetComponentProps } from "../../runtime/widget-registry"
import { useWidgetProps } from "../use-widget-props"
import { optionListPropsSchema } from "./option-list.schema"

export function OptionListWidget({ props, emit }: WidgetComponentProps) {
  const parsed = useWidgetProps("sense.option-list", optionListPropsSchema, props)
  if (!parsed) return null
  const { items, selected } = parsed
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li key={item.value}>
          <button
            type="button"
            aria-pressed={selected === item.value}
            onClick={() => emit("select", selected === item.value ? null : item.value)}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs transition-colors",
              selected === item.value
                ? "border-primary bg-primary/15 text-foreground"
                : "border-foreground/10 text-muted-foreground hover:text-foreground"
            )}
          >
            {item.label}
          </button>
        </li>
      ))}
    </ul>
  )
}
