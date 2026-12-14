/**
 * 数字座舱导航模块：布局与折叠方式同 Studio 侧栏（layouts/studio/StudioSidebar）。
 * 整列贴左、通高；顶部品牌，其下为最近、收藏、标签图标行；第一组空间、仪表盘、项目、我的、应用；
 * 第二组知识地图、第五世界、收集箱、联系人；底部垃圾箱、设置。
 * 展开 180px，收起为 64px 图标栏（图标下方显示小字名称）；折叠按钮是侧栏右缘的圆形按钮。
 * 导航项由应用结构文档注入；带 app 的导航项是应用入口，点击跳转到应用页面。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronDown } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect } from "react"
import { Brand } from "@/components/brand/Brand"
import { ContactsPanel } from "@/components/common/ContactsPanel"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useSdocApps } from "@/features/sdoc/data/queries"
import { getSdocIcon } from "@/features/sdoc/runtime/icons"
import { useTagFilterStore } from "@/features/sdoc/tags/tag-filter-store"
import { cn } from "@/lib/utils"
import { isCockpitNavPanel, useCockpitStore } from "./store"

/**
 * 导航项：key 为二级面板（文档分区、设置）、apps（应用列表）或 contacts（联系人面板）；
 * 设置 app 时为应用入口，点击跳转到该应用的页面。
 */
export interface CockpitNavItem {
  key: string
  label: string
  icon: string
  /** 应用键，对应内置应用清单 */
  app?: string
}

export interface CockpitNavProps {
  /** 品牌标题 */
  title: string
  /** 品牌下方的图标行，只显示图标 */
  quick: CockpitNavItem[]
  main: CockpitNavItem[]
  secondary: CockpitNavItem[]
  /** 固定在导航底部 */
  bottom: CockpitNavItem[]
}

/** 导航项的三种样式：分组项（同 Studio 分区项）、图标行、底部项 */
type ItemVariant = "section" | "icon" | "footer"

export function CockpitNav({ title, quick, main, secondary, bottom }: CockpitNavProps) {
  const collapsed = useCockpitStore((s) => s.navCollapsed)
  const navPanel = useCockpitStore((s) => s.navPanel)
  const toggleNav = useCockpitStore((s) => s.toggleNav)
  const toggleNavPanel = useCockpitStore((s) => s.toggleNavPanel)
  const setAppsOpen = useCockpitStore((s) => s.setAppsOpen)
  const openNavPanel = useCockpitStore((s) => s.openNavPanel)
  const tagOpenRequest = useTagFilterStore((s) => s.openRequest)
  const { data: apps = [] } = useSdocApps()
  const pathname = usePathname()
  const router = useRouter()

  // 其他页面（如「我的」）点击标签时，打开「标签」面板
  useEffect(() => {
    if (tagOpenRequest > 0) openNavPanel("tags")
  }, [tagOpenRequest, openNavPanel])

  const renderItem = ({ key, label, icon, app }: CockpitNavItem, variant: ItemVariant) => {
    const Icon = getSdocIcon(icon)
    const appHref = app ? apps.find((item) => item.key === app)?.href : undefined
    const active = appHref ? pathname === appHref : navPanel === key
    const onClick = () => {
      if (app) {
        // 应用尚未上线时打开应用列表
        if (appHref) router.push(appHref)
        else setAppsOpen(true)
      } else if (key === "apps") {
        setAppsOpen(true)
      } else if (isCockpitNavPanel(key)) {
        toggleNavPanel(key)
      }
    }
    const contacts = key === "contacts"
    // 图标行与收起后的底部项只显示图标，名称放进提示
    const iconOnly = variant === "icon" || (variant === "footer" && collapsed)

    const button = (
      <button
        type="button"
        // 联系人由弹出面板接管点击
        onClick={contacts ? undefined : onClick}
        aria-label={label}
        aria-pressed={contacts ? undefined : active}
        title={contacts && iconOnly ? label : undefined}
        className={cn(
          "group/nav flex rounded-lg text-left transition-all duration-200",
          "hover:bg-foreground/[0.04]",
          active
            ? "bg-foreground/[0.08] text-foreground ring-1 ring-foreground/[0.12]"
            : "text-muted-foreground hover:text-foreground",
          variant === "section" &&
            (collapsed
              ? "w-full flex-col items-center gap-1 px-1 py-1.5"
              : "w-full flex-row items-center gap-3 px-2 py-1.5"),
          iconOnly && "size-9 items-center justify-center",
          variant === "footer" &&
            !collapsed &&
            "w-full items-center gap-2 px-3 py-2 font-medium text-xs"
        )}
      >
        {variant === "section" ? (
          <>
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-200",
                active
                  ? "text-primary"
                  : "bg-foreground/[0.04] text-foreground/60 group-hover/nav:bg-foreground/[0.08]"
              )}
            >
              <Icon className="size-[18px]" />
            </span>
            {collapsed ? (
              <span className="w-full truncate text-center text-[10px] leading-tight">{label}</span>
            ) : (
              <span className="truncate font-medium text-sm">{label}</span>
            )}
          </>
        ) : (
          <>
            <Icon className={cn("size-4 shrink-0", active && "text-primary")} />
            {!iconOnly && <span className="flex-1 truncate">{label}</span>}
          </>
        )}
      </button>
    )

    // 联系人弹出面板与提示共用触发按钮会冲突，只显示图标时用 title 代替提示
    if (contacts) {
      return (
        <ContactsPanel side="right" align="start">
          {button}
        </ContactsPanel>
      )
    }
    if (!iconOnly) return button
    return (
      <Tooltip>
        <TooltipTrigger render={button} />
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    )
  }

  const renderGroup = (items: CockpitNavItem[]) => (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <li key={item.key}>{renderItem(item, "section")}</li>
      ))}
    </ul>
  )

  return (
    <nav
      aria-label="数字座舱导航"
      data-collapsed={collapsed}
      className={cn(
        "relative flex h-full shrink-0 flex-col border-foreground/6 border-r bg-card/80 transition-[width] duration-200",
        collapsed ? "w-16" : "w-[180px]"
      )}
    >
      {/* 右缘折叠按钮，与品牌区垂直居中 */}
      <button
        type="button"
        onClick={toggleNav}
        className="absolute top-6 -right-3 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-full border border-foreground/8 bg-background text-muted-foreground shadow-sm hover:text-foreground"
        aria-label={collapsed ? "展开导航" : "收起导航"}
      >
        <ChevronDown
          className={cn("size-3.5 transition-transform", collapsed ? "-rotate-90" : "rotate-90")}
        />
      </button>

      {/* 品牌区：logo 与 Studio 侧栏相同（Brand），名称用结构文档注入的标题；高度与顶栏一致 */}
      <div
        className={cn(
          "flex h-12 shrink-0 items-center gap-2",
          collapsed ? "justify-center" : "px-4"
        )}
      >
        <Brand collapsed size="sm" href="/sdoc" />
        {!collapsed && (
          <Link href="/sdoc" className="truncate font-bold text-base text-foreground">
            {title}
          </Link>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2">
        <ul
          className={cn(
            "flex gap-1 pb-2",
            collapsed ? "flex-col items-center" : "flex-row justify-between px-1"
          )}
        >
          {quick.map((item) => (
            <li key={item.key}>{renderItem(item, "icon")}</li>
          ))}
        </ul>
        <div className="mb-2 h-px bg-foreground/6" />
        {renderGroup(main)}
        <div className="my-2 h-px bg-foreground/6" />
        {renderGroup(secondary)}
      </div>

      <ul
        className={cn(
          "flex shrink-0 gap-1 border-foreground/6 border-t p-2",
          collapsed ? "flex-col items-center" : "flex-col"
        )}
      >
        {bottom.map((item) => (
          <li key={item.key} className={cn(!collapsed && "w-full")}>
            {renderItem(item, "footer")}
          </li>
        ))}
      </ul>
    </nav>
  )
}
