/**
 * 基础语义组件 sense.card（容器）：带标题与徽标的卡片，children 依次纵向排列。
 * 属性见 card.schema.ts；不依赖业务组件，外观用 components/ui 的基础样式。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Badge } from "@/components/ui/badge"
import type { WidgetComponentProps } from "../../runtime/widget-registry"
import { useWidgetProps } from "../use-widget-props"
import { cardPropsSchema } from "./card.schema"

export function CardWidget({ props, children }: WidgetComponentProps) {
  const parsed = useWidgetProps("sense.card", cardPropsSchema, props)
  if (!parsed) return <>{children}</>
  return (
    <section className="rounded-xl bg-card/80 p-3 shadow-sm backdrop-blur">
      {(parsed.title || parsed.badge) && (
        <header className="mb-3 flex items-center justify-between gap-2">
          <h3 className="truncate font-medium text-sm">{parsed.title}</h3>
          {parsed.badge && (
            <Badge variant="secondary" className="shrink-0">
              {parsed.badge}
            </Badge>
          )}
        </header>
      )}
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  )
}
