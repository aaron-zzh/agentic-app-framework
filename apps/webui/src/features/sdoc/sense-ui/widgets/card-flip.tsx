/**
 * 基础语义组件 sense.card-flip（原子）：把条目列表展示为一组翻转卡片。
 * 正面：占位封面（见 ../cover.ts）加图标、标题、副标题；背面：说明，条目引用了文档时带「打开」按钮（按钮不触发翻面）。
 * 两种用法：
 * - CardFlipList：纯展示，由画板引擎在 card-flip 视图或标了 view: card-flip 的列表块中使用，onOpen 打开文档；
 * - CardFlipWidget：组件树中的 sense.card-flip，属性按 card-flip.schema.ts 校验，「打开」发出 open 动作。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { usePlaceholderCover } from "../core/cover"
import type { ListItem } from "../core/list-item"
import { useSenseUi } from "../core/provider"
import type { WidgetComponentProps } from "../core/registry"
import { BUTTON_OUTLINE_SM } from "../core/styles"
import { useWidgetProps } from "../core/use-widget-props"
import { cardFlipPropsSchema } from "./card-flip.schema"
import { FlipCard } from "./flip-card"

// 正面：本地占位封面铺满，底部渐暗衬出白字
function Front({ item }: { item: ListItem }) {
  const { icon } = useSenseUi()
  const cover = usePlaceholderCover()
  const Icon = icon(item.icon ?? "square")
  return (
    <div
      className="relative flex h-full flex-col bg-center bg-cover p-4 text-white"
      style={{ backgroundImage: cover(item.key) }}
    >
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
      <span className="relative flex size-9 items-center justify-center rounded-lg bg-background/70 backdrop-blur-sm">
        <Icon className="size-5 text-primary" />
      </span>
      <div className="relative mt-auto">
        {item.subtitle && <p className="text-white/80 text-xs">{item.subtitle}</p>}
        <h3 className="mt-1 font-semibold text-lg leading-tight">{item.title}</h3>
      </div>
    </div>
  )
}

function Back({ item, onOpen }: { item: ListItem; onOpen?: (ref: string) => void }) {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="font-medium text-sm">{item.title}</p>
      <p className="line-clamp-6 text-muted-foreground text-xs leading-relaxed">
        {item.description ?? "（无说明）"}
      </p>
      {item.ref && onOpen && (
        <button
          type="button"
          className={`${BUTTON_OUTLINE_SM} mt-auto`}
          onClick={() => item.ref && onOpen(item.ref)}
        >
          打开
        </button>
      )}
    </div>
  )
}

export function CardFlipList({
  items,
  onOpen
}: {
  items: ListItem[]
  onOpen?: (ref: string) => void
}) {
  if (items.length === 0) return <p className="text-muted-foreground text-sm">（无条目）</p>
  return (
    <ul className="flex flex-wrap gap-6 pb-8">
      {items.map((item) => (
        <li key={item.key}>
          <FlipCard
            label={item.title}
            className="w-[180px]"
            front={<Front item={item} />}
            back={<Back item={item} onOpen={onOpen} />}
          />
        </li>
      ))}
    </ul>
  )
}

export function CardFlipWidget({ props, emit }: WidgetComponentProps) {
  const parsed = useWidgetProps("sense.card-flip", cardFlipPropsSchema, props)
  if (!parsed) return null
  return <CardFlipList items={parsed.items} onOpen={(ref) => emit("open", ref)} />
}
