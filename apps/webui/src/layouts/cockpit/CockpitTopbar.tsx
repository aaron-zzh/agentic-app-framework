/**
 * 数字座舱顶栏模块：导航区的子槽，布局与收起方式同 Studio 顶栏（品牌在导航顶部，顶栏不再显示）。
 * 右侧先挂模块（如工具箱图标），再是操作按钮：
 * 布局切换、日历、联系人、通知（有进行中的任务时带圆点，点击开合底栏监控区）、助理、属性区开关、亮暗切换、主题设置与「我的」。
 * 日历尚未接入，点击显示占位；联系人复用全站联系人面板。
 * 右侧模块与显示的操作及顺序由应用结构文档注入。
 * 顶栏可收起：收起后高度归零，只留下沿的把手，点击展开。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Bell, Bot, CalendarDays, PanelRight, UserRound, Users } from "lucide-react"
import Link from "next/link"
import { Fragment } from "react"
import { CollapseHandle } from "@/components/common/CollapseHandle"
import { ContactsPanel } from "@/components/common/ContactsPanel"
import { SettingsButton } from "@/components/common/SettingsButton"
import { ThemeToggle } from "@/components/common/ThemeToggle"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { ModuleOutlet } from "@/features/sdoc/runtime/module-registry"
import type { ModuleNode } from "@/features/sdoc/runtime/structure"
import { LayoutSwitcher } from "@/features/sdoc/workspace/LayoutSwitcher"
import { useActiveTasks } from "@/lib/api/rest/ai/task"
import { cn } from "@/lib/utils"
import { useCockpitStore } from "./store"

/** 顶栏可显示的操作 */
export type TopbarAction =
  | "layout"
  | "calendar"
  | "contacts"
  | "notifications"
  | "assistant"
  | "aside"
  | "theme"
  | "settings"
  | "me"

export interface CockpitTopbarProps {
  /** 挂在右侧操作之前的模块节点（如工具箱），由结构文档注入 */
  modules?: ModuleNode[]
  actions: TopbarAction[]
}

export function CockpitTopbar({ modules = [], actions }: CockpitTopbarProps) {
  const collapsed = useCockpitStore((s) => s.topbarCollapsed)
  const toggleTopbar = useCockpitStore((s) => s.toggleTopbar)
  const toggleAside = useCockpitStore((s) => s.toggleAside)
  const asideOpen = useCockpitStore((s) => s.asideOpen)
  const setAssistantOpen = useCockpitStore((s) => s.setAssistantOpen)
  const panelOpen = useCockpitStore((s) => s.panelOpen)
  const togglePanel = useCockpitStore((s) => s.togglePanel)
  const { data: activeTasks } = useActiveTasks()
  const hasActiveTasks = (activeTasks?.length ?? 0) > 0

  const iconAction = (
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    pressed?: boolean
  ) => (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={label}
            aria-pressed={pressed}
            onClick={onClick}
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )

  return (
    <div className="relative z-30 shrink-0">
      {/* 收起时高度归零并上移隐藏，内容区随之上移；把手在裁剪层之外，始终可见 */}
      <div
        className={cn("overflow-hidden transition-[height] duration-200", collapsed ? "h-0" : "h-12")}
      >
        <header
          inert={collapsed}
          className={cn(
            "flex h-12 items-center gap-3 border-foreground/6 border-b bg-background/60 px-4",
            "backdrop-blur-md transition-transform duration-200",
            collapsed && "-translate-y-full"
          )}
        >
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {modules.map((node) => (
              <ModuleOutlet key={node.id} node={node} />
            ))}
            {actions.map((action) => {
              switch (action) {
                case "layout":
                  return <LayoutSwitcher key={action} />
                case "calendar":
                  return (
                    <Popover key={action}>
                      <PopoverTrigger render={<Button variant="ghost" size="icon" aria-label="日历" />}>
                        <CalendarDays className="size-4" />
                      </PopoverTrigger>
                      <PopoverContent align="end" className="w-72">
                        <Empty>
                          <EmptyHeader>
                            <EmptyTitle>日历即将上线</EmptyTitle>
                            <EmptyDescription>日程、待办与学习计划将显示在这里</EmptyDescription>
                          </EmptyHeader>
                        </Empty>
                      </PopoverContent>
                    </Popover>
                  )
                case "contacts":
                  return (
                    <ContactsPanel key={action}>
                      <Button variant="ghost" size="icon" aria-label="联系人">
                        <Users className="size-4" />
                      </Button>
                    </ContactsPanel>
                  )
                case "notifications":
                  return (
                    <Fragment key={action}>
                      {iconAction(
                        hasActiveTasks ? "通知与监控（有进行中的任务）" : "通知与监控",
                        <span className="relative">
                          <Bell className="size-4" />
                          {hasActiveTasks && (
                            <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary" />
                          )}
                        </span>,
                        togglePanel,
                        panelOpen
                      )}
                    </Fragment>
                  )
                case "assistant":
                  return (
                    <Fragment key={action}>
                      {iconAction("助理", <Bot className="size-4" />, () => setAssistantOpen(true))}
                    </Fragment>
                  )
                case "aside":
                  return (
                    <Fragment key={action}>
                      {iconAction("属性区", <PanelRight className="size-4" />, toggleAside, asideOpen)}
                    </Fragment>
                  )
                case "theme":
                  return <ThemeToggle key={action} />
                case "settings":
                  return <SettingsButton key={action} />
                case "me":
                  return (
                    <Button
                      key={action}
                      variant="ghost"
                      size="icon"
                      aria-label="我的"
                      nativeButton={false}
                      render={<Link href="/studio/me" />}
                    >
                      <UserRound className="size-4" />
                    </Button>
                  )
              }
            })}
          </div>
        </header>
      </div>
      <CollapseHandle
        collapsed={collapsed}
        onToggle={toggleTopbar}
        expandLabel="展开顶栏"
        collapseLabel="收起顶栏"
      />
    </div>
  )
}
