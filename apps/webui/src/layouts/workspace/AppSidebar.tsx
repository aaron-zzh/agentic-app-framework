/**
 * AppSidebar——侧边栏导航
 * @author AaronZZH & Kiro
 *
 * 支持：展开态（完整菜单） + 折叠态（仅图标）
 * 菜单数据优先从后端 API 获取，失败时 fallback 到本地静态配置
 */

"use client"

import { isExternalLink } from "@aaf/core"
import { useBoolean } from "@aaf/hooks"
import {
  Accessibility,
  BadgeCheck,
  Banknote,
  BarChart2,
  BarChart3,
  BookOpen,
  Bot,
  Box,
  BrainCircuit,
  CalendarCheck,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  ContactRound,
  Cpu,
  CreditCard,
  Database,
  DatabaseZap,
  FileText,
  FlaskConical,
  FolderOpen,
  FolderTree,
  Gift,
  GitBranch,
  GitCompareArrows,
  GitPullRequest,
  Globe,
  HeartHandshake,
  HeartPulse,
  History,
  Image,
  Images,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  ListChecks,
  ListRestart,
  type LucideIcon,
  Mail,
  Menu,
  MessageSquare,
  MessageSquareCode,
  Package,
  Percent,
  Pill,
  Receipt,
  RefreshCw,
  ScrollText,
  Settings,
  Shapes,
  Shield,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Ticket,
  Trash2,
  TriangleAlert,
  Users,
  Video,
  Wand2,
  Workflow
} from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useCallback, useMemo } from "react"
import { Brand } from "@/components/brand/Brand"
import { Skeleton } from "@/components/ui/skeleton"
import { useLicenseStatus } from "@/lib/api/rest/billing"
import { useUserMenus } from "@/lib/api/rest/user"
import { useAuthStore } from "@/lib/store/auth-store"
import { useUIStore } from "@/lib/store/ui-store"
import { cn } from "@/lib/utils/cn"
import {
  buildNavConfig,
  buildNavFromApi,
  buildOfficialNavConfig,
  type NavGroup,
  type NavItem
} from "./nav-config"

/** 图标名 → lucide 组件映射（后端返回的 icon 字段对应此表） */
const ICON_MAP: Record<string, LucideIcon> = {
  "layout-dashboard": LayoutDashboard,
  "file-text": FileText,
  users: Users,
  "check-square": CheckSquare,
  settings: Settings,
  "trash-2": Trash2,
  "book-open": BookOpen,
  bot: Bot,
  "credit-card": CreditCard,
  "folder-open": FolderOpen,
  "git-branch": GitBranch,
  globe: Globe,
  mail: Mail,
  "message-square": MessageSquare,
  package: Package,
  shield: Shield,
  "shopping-cart": ShoppingCart,
  workflow: Workflow,
  // AI 创作
  sparkles: Sparkles,
  video: Video,
  box: Box,
  image: Image,
  images: Images,
  // 开发工具
  "scroll-text": ScrollText,
  "git-pull-request": GitPullRequest,
  "bar-chart-3": BarChart3,
  "bar-chart-2": BarChart2,
  // 会员中心 / 管理
  receipt: Receipt,
  "badge-check": BadgeCheck,
  ticket: Ticket,
  clock: Clock,
  menu: Menu,
  database: Database,
  "database-zap": DatabaseZap,
  "wand-2": Wand2,
  // 分销
  percent: Percent,
  banknote: Banknote,
  // 系统
  cpu: Cpu,
  "flask-conical": FlaskConical,
  "sliders-horizontal": SlidersHorizontal,
  "layout-template": LayoutTemplate,
  "clipboard-list": ClipboardList,
  "list-restart": ListRestart,
  "shield-check": ShieldCheck,
  layers: Layers,
  // 智能治理
  "brain-circuit": BrainCircuit,
  "folder-tree": FolderTree,
  "message-square-code": MessageSquareCode,
  // 知识库本体
  "git-compare-arrows": GitCompareArrows,
  sprout: Sprout,
  shapes: Shapes,
  history: History,
  "refresh-cw": RefreshCw,
  // 养老
  accessibility: Accessibility,
  "calendar-check": CalendarCheck,
  "clipboard-check": ClipboardCheck,
  "contact-round": ContactRound,
  "heart-handshake": HeartHandshake,
  "heart-pulse": HeartPulse,
  "list-checks": ListChecks,
  pill: Pill,
  "shopping-bag": ShoppingBag,
  "triangle-alert": TriangleAlert
}

function NavIcon({ name, className }: { name?: string; className?: string }) {
  const Icon = name ? ICON_MAP[name] : undefined
  if (!Icon) return <span className={cn("size-4 shrink-0", className)} />
  return <Icon className={cn("size-4 shrink-0", className)} />
}

/** 侧边栏 */
export function AppSidebar() {
  const pathname = usePathname()
  const { sidebarOpen, toggleSidebar } = useUIStore()
  const { data: menus, isLoading, isError } = useUserMenus()
  const { data: license } = useLicenseStatus()
  const userRoles = useAuthStore((s) => s.user?.roles)
  const hasOfficial =
    (license?.features?.includes("official-console") ?? false) &&
    (userRoles?.includes("SUPER_ADMIN") ?? false)

  /** 过滤静态 fallback 中需要特定角色的菜单项 */
  const filterByRole = useCallback(
    (groups: NavGroup[]): NavGroup[] =>
      groups
        .map((g) => ({
          ...g,
          items: g.items.filter(
            (item) => !item.allowedRoles || item.allowedRoles.some((r) => userRoles?.includes(r))
          )
        }))
        .filter((g) => g.items.length > 0),
    [userRoles]
  )

  const navConfig = useMemo(() => {
    const appendWorkflow = (groups: NavGroup[]) => {
      const containsPath = (items: NavItem[], path: string): boolean =>
        items.some((item) => item.path === path || containsPath(item.children ?? [], path))
      const items: NavItem[] = []
      if (!groups.some((group) => containsPath(group.items, "/workflow"))) {
        items.push({ title: "审批中心", path: "/workflow", icon: "check-square" })
      }
      if (
        userRoles?.some((role) => role === "ADMIN" || role === "SUPER_ADMIN") &&
        !groups.some((group) => containsPath(group.items, "/workflow/design"))
      ) {
        items.push({ title: "工作流设计", path: "/workflow/design", icon: "workflow" })
      }
      return items.length > 0 ? [...groups, { subheader: "工作流", items }] : groups
    }
    const appendOfficial = (groups: NavGroup[]) =>
      hasOfficial ? [...groups, buildOfficialNavConfig()] : groups
    if (menus) return appendOfficial(appendWorkflow(buildNavFromApi(menus)))
    if (isError) return appendOfficial(appendWorkflow(filterByRole(buildNavConfig())))
    return null
  }, [menus, isError, hasOfficial, filterByRole, userRoles])

  return (
    <aside
      className={cn(
        "relative flex shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground transition-[width] duration-200",
        sidebarOpen ? "w-(--layout-sidebar-width)" : "w-(--layout-sidebar-collapsed-width)"
      )}
    >
      {/* 边缘折叠按钮 */}
      <button
        type="button"
        onClick={toggleSidebar}
        className="absolute top-[calc(var(--layout-header-height)/2)] -right-3 z-10 flex size-6 -translate-y-1/2 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm hover:text-foreground"
        aria-label={sidebarOpen ? "收起侧边栏" : "展开侧边栏"}
      >
        <ChevronDown
          className={cn("size-3.5 transition-transform", sidebarOpen ? "-rotate-90" : "rotate-90")}
        />
      </button>

      {/* Brand */}
      <div className="flex h-(--layout-header-height) items-center px-4">
        <Brand collapsed={!sidebarOpen} href="/" />
      </div>

      {/* 导航 */}
      <nav className="flex-1 overflow-y-auto px-4 py-2">
        {isLoading && !navConfig ? (
          <NavSkeleton collapsed={!sidebarOpen} />
        ) : (
          (navConfig ?? buildNavConfig()).map((group, index) => (
            <NavGroupSection
              key={group.subheader}
              group={group}
              pathname={pathname}
              collapsed={!sidebarOpen}
              defaultOpen={index === 0}
            />
          ))
        )}
      </nav>

      {/* 固定设置入口 */}
      <div className="border-t px-2 py-2">
        <Link
          href="/settings/invite"
          className={cn(
            "mb-1 flex w-full items-center gap-2 rounded-md py-1.5 text-amber-500 text-sm transition-colors hover:bg-amber-500/10",
            !sidebarOpen && "justify-center px-2"
          )}
          style={sidebarOpen ? { paddingLeft: 8, paddingRight: 8 } : undefined}
          title={!sidebarOpen ? "邀请奖励" : undefined}
        >
          <Gift className="size-4 shrink-0" />
          {sidebarOpen && <span className="flex-1 truncate">邀请奖励</span>}
        </Link>
        <Link
          href="/settings"
          className={cn(
            "flex w-full items-center gap-2 rounded-md py-1.5 text-muted-foreground text-sm transition-colors hover:bg-sidebar-accent hover:text-foreground",
            pathname.startsWith("/settings") && "bg-primary/10 font-medium text-primary",
            !sidebarOpen && "justify-center px-2"
          )}
          style={sidebarOpen ? { paddingLeft: 8, paddingRight: 8 } : undefined}
          title={!sidebarOpen ? "设置" : undefined}
        >
          <Settings className="size-4 shrink-0" />
          {sidebarOpen && <span className="flex-1 truncate">设置</span>}
        </Link>
      </div>
    </aside>
  )
}

/** 菜单加载骨架屏 */
function NavSkeleton({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="space-y-4 p-2">
      {["g1", "g2", "g3", "g4"].map((gKey) => (
        <div key={gKey} className="space-y-2">
          {!collapsed && <Skeleton className="h-3 w-16" />}
          {["a", "b", "c"].map((iKey) => (
            <Skeleton key={`${gKey}-${iKey}`} className={cn("h-7", collapsed ? "w-8" : "w-full")} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** 导航分组 */
function NavGroupSection({
  group,
  pathname,
  collapsed,
  defaultOpen
}: {
  group: NavGroup
  pathname: string
  collapsed: boolean
  defaultOpen: boolean
}) {
  const { value: open, onToggle: toggleOpen } = useBoolean(defaultOpen)

  return (
    <div className="mb-3">
      {/* 分组标题 */}
      {collapsed ? (
        <div className="mx-2 my-2 border-t" />
      ) : (
        <button
          type="button"
          onClick={toggleOpen}
          className="flex w-full items-center gap-2 px-2 py-1"
          aria-expanded={open}
        >
          <span className="flex-1 text-left font-medium text-muted-foreground text-xs uppercase tracking-wide">
            {group.subheader}
          </span>
          <span
            className={cn(
              "shrink-0 text-muted-foreground transition-transform",
              open && "rotate-90"
            )}
          >
            <ChevronRight className="size-3.5" />
          </span>
        </button>
      )}

      {(open || collapsed) && (
        <ul className="mt-0.5 space-y-0.5">
          {group.items.map((item) => (
            <NavItemRow key={item.path} item={item} pathname={pathname} collapsed={collapsed} />
          ))}
        </ul>
      )}
    </div>
  )
}

/** 菜单项内容（图标 + 文字 + badge + 展开箭头） */
function NavItemContent({
  item,
  depth,
  collapsed,
  childOpen
}: {
  item: NavItem
  depth: number
  collapsed: boolean
  childOpen: boolean
}) {
  return (
    <>
      {depth === 0 && <NavIcon name={item.icon} />}
      {depth > 0 && !collapsed && (
        <span className="size-1.5 shrink-0 rounded-full bg-current opacity-30" />
      )}
      {!collapsed && <span className="flex-1 truncate text-left">{item.title}</span>}
      {!collapsed && item.badge && (
        <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-primary text-xs">
          {item.badge}
        </span>
      )}
      {!collapsed && item.children && item.children.length > 0 && (
        <span
          className={cn(
            "shrink-0 text-muted-foreground transition-transform",
            childOpen && "rotate-90"
          )}
        >
          <ChevronRight className="size-3.5" />
        </span>
      )}
    </>
  )
}

/** 单个菜单项（支持递归子菜单） */
function NavItemRow({
  item,
  pathname,
  collapsed,
  depth = 0
}: {
  item: NavItem
  pathname: string
  collapsed: boolean
  depth?: number
}) {
  const { value: childOpen, onToggle: toggleChild } = useBoolean(false)
  const isActive = item.deepMatch ? pathname.startsWith(item.path) : pathname === item.path
  const hasChildren = !collapsed && item.children && item.children.length > 0

  const itemClass = cn(
    "flex w-full items-center gap-2 rounded-md py-1.5 text-sm transition-colors hover:bg-sidebar-accent hover:text-foreground",
    isActive && "bg-primary/10 font-medium text-primary",
    item.disabled && "pointer-events-none opacity-50",
    collapsed && "justify-center px-2"
  )

  const itemStyle = collapsed ? undefined : { paddingLeft: `${depth * 12 + 8}px`, paddingRight: 8 }
  const content = (
    <NavItemContent item={item} depth={depth} collapsed={collapsed} childOpen={childOpen} />
  )

  return (
    <li>
      {hasChildren ? (
        <button
          type="button"
          onClick={() => toggleChild()}
          title={collapsed ? item.title : undefined}
          aria-expanded={childOpen}
          className={itemClass}
          style={itemStyle}
        >
          {content}
        </button>
      ) : isExternalLink(item.path) ? (
        <a
          href={item.path}
          target="_blank"
          rel="noopener noreferrer"
          title={collapsed ? item.title : undefined}
          className={itemClass}
          style={itemStyle}
        >
          {content}
        </a>
      ) : (
        <Link
          href={item.path}
          title={collapsed ? item.title : undefined}
          className={itemClass}
          style={itemStyle}
        >
          {content}
        </Link>
      )}

      {/* 子菜单 */}
      {hasChildren && childOpen && (
        <ul className="mt-0.5 space-y-0.5">
          {item.children?.map((child) => (
            <NavItemRow
              key={child.path}
              item={child}
              pathname={pathname}
              collapsed={collapsed}
              depth={depth + 1}
            />
          ))}
        </ul>
      )}
    </li>
  )
}
