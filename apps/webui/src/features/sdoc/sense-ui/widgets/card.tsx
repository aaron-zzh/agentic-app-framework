/**
 * 基础语义组件 sense.card（容器）：带标题与徽标的卡片，children 依次纵向排列。
 * 属性见 card.schema.ts；不依赖宿主组件，外观用 core/styles 的基础样式。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import type { WidgetComponentProps } from "../core/registry"
import { BADGE_SECONDARY } from "../core/styles"
import { useWidgetProps } from "../core/use-widget-props"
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
            <span className={BADGE_SECONDARY}>{parsed.badge}</span>
          )}
        </header>
      )}
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  )
}
