/**
 * 数字座舱导航模块：布局与折叠方式同 Studio 侧栏（layouts/studio/StudioSidebar）。
 * 整列贴左、通高；顶部品牌，其下按导航文档的分组渲染：icon 组为品牌下方的图标行，section 组为分组项，footer 组固定在底部。
 * 展开 180px，收起为 64px 图标栏（图标下方显示小字名称）；折叠按钮是侧栏右缘的圆形按钮。
 *
 * 导航项即文档引用（类似 Linux 中目录也是文件）：
 * - 引用目录文档（类型「目录」）：在导航二级面板列出其查询结果，再次点击关闭；
 * - 引用已上线的应用文档（类型「应用」，内容层有入口地址）：跳转到应用页面；
 * - 引用其他文档（如仪表盘、未上线的应用）：在工作区的焦点画板打开；
 * - command 项：shell.contacts 弹出联系人面板，其余经命令总线投递。
 * 导航项可用 open 显式指定打开方式（board 在焦点画板打开，如「垃圾箱」目录在画板中列出并可恢复；panel 在二级面板列出，
 * 只对目录有效，其他文档回落到焦点画板），不写时按上述类型决定。
 * 名称与图标不写时取被引文档的标题与图标。
 *
 * 数据注入：应用结构（数字座舱应用文档）经节点 props.source 注入导航区数据文档的引用；本模块按引用经 TanStack Query
 * 读取该文档（完整），内容按类型「导航」的 zod（navDocContentSchema）校验。导航项引用的文档只读摘要（标题、图标、类型），
 * 各项读取在合并窗口内由解析器合并为一次请求；应用文档的入口地址取自应用清单（useSdocApps，按 uid 对应），
 * 不再单读完整文档。读取不记「打开」。
 * 导航折叠、打开的目录等界面状态在 Zustand（store.ts），只存键与 uid，
 * 不复制文档数据。导航区数据文档是数字座舱应用文档的子文档，可在画板「源码」视图中修改。
 * 以容器组件 SenseContainer 承载，右击按 region:nav 上下文弹出环形工具菜单。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronDown } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect } from "react"
import type { z } from "zod"
import { Brand } from "@/components/brand/Brand"
import { ContactsPanel } from "@/components/common/ContactsPanel"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { SDOC_DIR_UIDS } from "@/features/sdoc/data/fixtures"
import type { navProps } from "@/features/sdoc/data/module-props"
import { useSdocApps, useSdocDoc, useSdocDocSummary } from "@/features/sdoc/data/queries"
import {
  type NavEntry,
  type NavGroup,
  navDocContentSchema
} from "@/features/sdoc/runtime/content-schemas"
import { sdocDebug } from "@/features/sdoc/runtime/debug-log"
import { isOfType, SDOC_TYPE_CODES } from "@/features/sdoc/runtime/doc-types"
import { getSdocIcon } from "@/features/sdoc/runtime/icons"
import { useSdocRuntime } from "@/features/sdoc/runtime/SdocRuntimeProvider"
import { issueText } from "@/features/sdoc/sense-ui/core/schema"
import { SenseContainer } from "@/features/sdoc/sense-ui/widgets/container"
import { useTagFilterStore } from "@/features/sdoc/tags/tag-filter-store"
import { useFocusedDoc } from "@/features/sdoc/workspace/use-focused-doc"
import { useOpenDoc } from "@/features/sdoc/workspace/use-open-doc"
import { isWorkspacePath } from "@/features/sdoc/workspace/workspace-path"
import { cn } from "@/lib/utils"
import { useCockpitStore } from "../shell/store"

/** 属性类型取自模块定义同一份 zod（module-props 的 navProps） */
export type CockpitNavProps = z.input<typeof navProps>

/** 导航项的三种样式：分组项（同 Studio 分区项）、图标行、底部项 */
type ItemVariant = "section" | "icon" | "footer"

function NavItem({ entry, variant }: { entry: NavEntry; variant: ItemVariant }) {
  const collapsed = useCockpitStore((s) => s.navCollapsed)
  const navPanel = useCockpitStore((s) => s.navPanel)
  const toggleNavPanel = useCockpitStore((s) => s.toggleNavPanel)
  // 导航项只需标题、图标与类型：读摘要（各项在合并窗口内合并为一次请求）
  const { data: doc } = useSdocDocSummary(entry.ref ?? null)
  // 打开方式：open 为 board 时一律在焦点画板打开；为 panel 时目录进二级面板，非目录文档没有可列出的结果，回落到焦点画板打开；
  // 不写时按类型决定（目录进二级面板，已上线的应用跳转，其余在焦点画板打开）
  const directory = isOfType(doc, SDOC_TYPE_CODES.directory)
  const inPanel = entry.open === "board" ? false : directory
  // 应用的入口地址取自应用清单（与画板菜单同一查询，不另发请求），按文档 uid 对应；显式指定 open 时不跳转
  const app = isOfType(doc, SDOC_TYPE_CODES.app) && entry.open === undefined
  const { data: apps } = useSdocApps()
  const appHref = app && doc ? apps?.find((item) => item.uid === doc.uid)?.href : undefined
  const { doc: focusedDoc } = useFocusedDoc()
  const { commands } = useSdocRuntime()
  const openDoc = useOpenDoc()
  const pathname = usePathname()
  const router = useRouter()

  const label = entry.label ?? doc?.title ?? entry.key
  const Icon = getSdocIcon(entry.icon ?? doc?.icon ?? "square")
  const active = inPanel
    ? navPanel === entry.ref
    : appHref
      ? pathname === appHref
      : entry.ref !== undefined && isWorkspacePath(pathname) && focusedDoc?.uid === entry.ref

  const onClick = () => {
    if (entry.command) {
      const shell = entry.command.startsWith("shell.")
      commands.dispatch({
        target: shell ? { kind: "shell" } : { kind: "focused" },
        type: entry.command
      })
      return
    }
    if (!doc) return
    if (inPanel) toggleNavPanel(doc.uid)
    else if (appHref) router.push(appHref)
    else openDoc(doc.uid)
  }
  const contacts = entry.command === "shell.contacts"
  // 图标行与收起后的底部项只显示图标，名称放进提示
  const iconOnly = variant === "icon" || (variant === "footer" && collapsed)

  const button = (
    <button
      type="button"
      // 二级面板按该属性找到被点的导航项，与它对齐
      data-nav-ref={entry.ref}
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

function NavGroupList({ group }: { group: NavGroup }) {
  const collapsed = useCockpitStore((s) => s.navCollapsed)
  if (group.style === "icon") {
    return (
      <ul
        className={cn(
          "flex gap-1 pb-2",
          collapsed ? "flex-col items-center" : "flex-row justify-between px-1"
        )}
      >
        {group.items.map((entry) => (
          <li key={entry.key}>
            <NavItem entry={entry} variant="icon" />
          </li>
        ))}
      </ul>
    )
  }
  return (
    <ul className="flex flex-col gap-1">
      {group.items.map((entry) => (
        <li key={entry.key}>
          <NavItem entry={entry} variant="section" />
        </li>
      ))}
    </ul>
  )
}

export function CockpitNav({ source }: CockpitNavProps) {
  const collapsed = useCockpitStore((s) => s.navCollapsed)
  const toggleNav = useCockpitStore((s) => s.toggleNav)
  const openNavPanel = useCockpitStore((s) => s.openNavPanel)
  const tagOpenRequest = useTagFilterStore((s) => s.openRequest)
  const { data: navDoc } = useSdocDoc(source)
  // 导航区数据文档由应用结构经 source 注入引用，内容按类型「导航」的 zod 校验（与类型文档同一份）
  const parsed = navDoc ? navDocContentSchema.safeParse(navDoc.content) : null
  const nav = parsed?.success ? parsed.data : null
  const navIssue = parsed && !parsed.success ? issueText(parsed.error) : ""
  const bodyGroups = nav?.groups.filter((group) => group.style !== "footer") ?? []
  const footerItems =
    nav?.groups.filter((group) => group.style === "footer").flatMap((group) => group.items) ?? []

  useEffect(() => {
    if (navIssue) sdocDebug.warn("模块", `导航区数据文档内容不合法：${navIssue}`)
  }, [navIssue])

  // 其他页面（如「我的」）点击标签时，打开「标签」目录
  useEffect(() => {
    if (tagOpenRequest > 0) openNavPanel(SDOC_DIR_UIDS.tags)
  }, [tagOpenRequest, openNavPanel])

  return (
    <SenseContainer
      as="nav"
      anchor="nav"
      contexts={["region:nav"]}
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
            {nav?.title ?? "数字座舱"}
          </Link>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2">
        {navDoc && !nav && (
          <p className="px-2 py-3 text-destructive text-xs">导航区数据文档内容格式有误</p>
        )}
        {bodyGroups.map((group, index) => (
          <div key={group.key}>
            {index > 0 && (
              <div
                className={cn(
                  "h-px bg-foreground/6",
                  bodyGroups[index - 1].style === "icon" ? "mb-2" : "my-2"
                )}
              />
            )}
            <NavGroupList group={group} />
          </div>
        ))}
      </div>

      {footerItems.length > 0 && (
        <ul
          className={cn(
            "flex shrink-0 gap-1 border-foreground/6 border-t p-2",
            collapsed ? "flex-col items-center" : "flex-col"
          )}
        >
          {footerItems.map((entry) => (
            <li key={entry.key} className={cn(!collapsed && "w-full")}>
              <NavItem entry={entry} variant="footer" />
            </li>
          ))}
        </ul>
      )}
    </SenseContainer>
  )
}
