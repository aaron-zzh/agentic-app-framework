/**
 * 应用首页的公共部件：标题区、新建卡片与分区标题，在线演示、视频剪辑等应用首页共用。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import type { ReactNode } from "react"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"

/** 应用首页的外框：标题与说明，下面放各分区 */
export function AppHome({
  title,
  summary,
  children
}: {
  title: string
  summary: string
  children: ReactNode
}) {
  return (
    <ScrollArea className="h-full">
      <div className="space-y-8 p-6">
        <header>
          <h2 className="font-semibold text-lg">{title}</h2>
          <p className="text-muted-foreground text-sm">{summary}</p>
        </header>
        {children}
      </div>
    </ScrollArea>
  )
}

/** 一个分区：标题（可带数量）与内容 */
export function AppHomeSection({
  title,
  count,
  children
}: {
  title: string
  count?: number
  children: ReactNode
}) {
  return (
    <section className="space-y-3">
      <h3 className="font-medium text-sm">
        {title}
        {count !== undefined && count > 0 && (
          <span className="ml-2 font-normal text-muted-foreground text-xs">{count}</span>
        )}
      </h3>
      {children}
    </section>
  )
}

/** 新建入口卡片的网格 */
export function CreateCards({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">{children}</div>
  )
}

/** 新建入口卡片；developing 时标「开发中」 */
export function CreateCard({
  icon,
  title,
  description,
  developing,
  onClick
}: {
  icon: ReactNode
  title: string
  description: string
  developing?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-start gap-3 rounded-xl border bg-card p-4 text-left transition-shadow hover:shadow-md"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary [&>svg]:size-5">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-medium text-sm">
          {title}
          {developing && <Badge variant="secondary">开发中</Badge>}
        </span>
        <span className="mt-0.5 block text-muted-foreground text-xs">{description}</span>
      </span>
    </button>
  )
}
