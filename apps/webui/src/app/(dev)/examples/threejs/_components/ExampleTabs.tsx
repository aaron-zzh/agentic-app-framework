/**
 * 示例标签页——把多个 Three.js 示例合并到同一页面
 * 仅挂载当前标签，避免同时存在多个 WebGL 上下文
 */

"use client"

import type { ReactNode } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export interface ExampleTab {
  value: string
  label: string
  content: ReactNode
}

export function ExampleTabs({
  tabs,
  defaultValue
}: {
  tabs: ExampleTab[]
  /** 默认标签；不存在于 tabs 时回退到第一个 */
  defaultValue?: string
}) {
  const initial = tabs.find((t) => t.value === defaultValue)?.value ?? tabs[0]?.value
  return (
    <Tabs defaultValue={initial} className="gap-0">
      <TabsList variant="line" className="mx-6 mt-4">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value}>
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value} keepMounted={false}>
          {tab.content}
        </TabsContent>
      ))}
    </Tabs>
  )
}
