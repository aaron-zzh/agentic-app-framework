/**
 * 基础语义组件 sense.button（原子）：按钮，点击发出 press。属性见 button.schema.ts。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useSenseUi } from "../core/provider"
import type { WidgetComponentProps } from "../core/registry"
import { BUTTON_OUTLINE_SM } from "../core/styles"
import { useWidgetProps } from "../core/use-widget-props"
import { buttonPropsSchema } from "./button.schema"

export function ButtonWidget({ props, emit }: WidgetComponentProps) {
  const { icon } = useSenseUi()
  const parsed = useWidgetProps("sense.button", buttonPropsSchema, props)
  if (!parsed) return null
  const Icon = parsed.icon ? icon(parsed.icon) : null
  return (
    <button type="button" className={BUTTON_OUTLINE_SM} onClick={() => emit("press")}>
      {Icon && <Icon className="size-4" />}
      {parsed.label}
    </button>
  )
}
