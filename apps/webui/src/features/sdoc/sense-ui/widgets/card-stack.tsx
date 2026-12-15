/**
 * 基础语义组件 sense.card-stack（原子）：把条目列表展示为一叠卡片，逐张翻看。
 * 卡面：占位封面（见 ../cover.ts）加图标、标题、副标题；点顶部卡片打开详情（说明、序号），条目引用了文档时主操作为「打开」。
 * 两种用法：
 * - CardStackList：纯展示，由画板引擎在 card-stack 视图或标了 view: card-stack 的列表块中使用，onOpen 打开文档；
 * - CardStackWidget：组件树中的 sense.card-stack，属性按 card-stack.schema.ts 校验，「打开」发出 open 动作。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { usePlaceholderCover } from "../core/cover"
import type { ListItem } from "../core/list-item"
import { useSenseUi } from "../core/provider"
import type { WidgetComponentProps } from "../core/registry"
import { useWidgetProps } from "../core/use-widget-props"
import { cardStackPropsSchema } from "./card-stack.schema"
import { CardStack, type DeckCard } from "./stack-deck"

// 插图：本地占位封面铺满，左上角用磨砂小牌标出条目图标
function Art({ coverKey, icon }: { coverKey: string; icon?: string }) {
  const host = useSenseUi()
  const cover = usePlaceholderCover()
  const Icon = host.icon(icon ?? "square")
  return (
    <span
      className="relative block h-full w-full bg-center bg-cover"
      style={{ backgroundImage: cover(coverKey) }}
    >
      <span className="absolute top-2 left-2 flex size-8 items-center justify-center rounded-lg bg-background/70 backdrop-blur-sm">
        <Icon className="size-4 text-primary" />
      </span>
    </span>
  )
}

function toDeckCards(items: ListItem[]): DeckCard[] {
  return items.map((item, index) => ({
    id: item.key,
    title: item.title,
    subtitle: item.subtitle ?? "",
    art: <Art coverKey={item.key} icon={item.icon} />,
    description: item.description ?? "（无说明）",
    specs: [
      { label: "序号", value: `${index + 1} / ${items.length}` },
      { label: "可打开", value: item.ref ? "是" : "否" }
    ]
  }))
}

export function CardStackList({
  items,
  onOpen
}: {
  items: ListItem[]
  onOpen?: (ref: string) => void
}) {
  if (items.length === 0) return <p className="text-muted-foreground text-sm">（无条目）</p>
  return (
    <CardStack
      cards={toDeckCards(items)}
      actionLabel="打开"
      onAction={(card) => {
        const ref = items.find((item) => item.key === card.id)?.ref
        if (ref && onOpen) onOpen(ref)
      }}
    />
  )
}

export function CardStackWidget({ props, emit }: WidgetComponentProps) {
  const parsed = useWidgetProps("sense.card-stack", cardStackPropsSchema, props)
  if (!parsed) return null
  return <CardStackList items={parsed.items} onOpen={(ref) => emit("open", ref)} />
}
