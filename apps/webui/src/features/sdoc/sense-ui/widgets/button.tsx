/**
 * 基础语义组件 sense.button（原子）：按钮，点击发出 press。属性见 button.schema.ts。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Button } from "@/components/ui/button"
import { getSdocIcon } from "../../runtime/icons"
import type { WidgetComponentProps } from "../../runtime/widget-registry"
import { useWidgetProps } from "../use-widget-props"
import { buttonPropsSchema } from "./button.schema"

export function ButtonWidget({ props, emit }: WidgetComponentProps) {
  const parsed = useWidgetProps("sense.button", buttonPropsSchema, props)
  if (!parsed) return null
  const Icon = parsed.icon ? getSdocIcon(parsed.icon) : null
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => emit("press")}>
      {Icon && <Icon className="size-4" />}
      {parsed.label}
    </Button>
  )
}
