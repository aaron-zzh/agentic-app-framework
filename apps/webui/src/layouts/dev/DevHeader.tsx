/**
 * DevHeader——开发调试页顶栏
 * Brand + 导航菜单 + 主题切换 + 登录状态
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronDown } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Brand } from "@/components/brand/Brand"
import { SettingsButton } from "@/components/common/SettingsButton"
import { ThemeToggle } from "@/components/common/ThemeToggle"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import { paths } from "@/lib/constants/paths"
import { useScrollOffset } from "@/lib/hooks/use-scroll-offset"
import { useAuthStore } from "@/lib/store/auth-store"
import { cn } from "@/lib/utils/cn"

interface NavPage {
  label: string
  href: string
}

interface NavSubmenu {
  label: string
  pages: NavPage[]
}

interface NavMenuDef {
  label: string
  pages: NavPage[]
  /** 分隔线之后的第二组页面 */
  extraPages?: NavPage[]
  /** 二级子菜单，显示在页面列表之后 */
  submenus?: NavSubmenu[]
}

// 顶栏下拉菜单，菜单名取 /examples 总览页分类名的第一个词
const navMenus: NavMenuDef[] = [
  {
    label: "组件",
    pages: [
      { label: "基础", href: "/components/ui" },
      { label: "表单", href: "/components/form" },
      { label: "反馈", href: "/components/feedback" },
      { label: "动画", href: "/components/animate" }
    ],
    extraPages: [
      { label: "样式展示", href: "/examples/style-showcase" },
      { label: "科技风格", href: "/examples/tech-style" },
      { label: "动态图标", href: "/examples/lottie" },
      { label: "图片优化", href: "/examples/next-image" }
    ]
  },
  {
    label: "数据",
    pages: [
      { label: "GraphQL", href: "/examples/graphql" },
      { label: "React Query", href: "/examples/react-query" },
      { label: "Next.js 特性", href: "/examples/nextjs-features" }
    ],
    submenus: [
      {
        label: "Zustand",
        pages: [
          { label: "总览", href: "/examples/zustand" },
          { label: "小熊", href: "/examples/zustand/bear" },
          { label: "时钟", href: "/examples/zustand/clock" },
          { label: "计数器", href: "/examples/zustand/counter" }
        ]
      }
    ]
  },
  {
    label: "智能",
    pages: [
      { label: "实时对话", href: "/examples/realtime-conversation" },
      { label: "对话组件", href: "/examples/assistant-ui" },
      { label: "语音识别", href: "/examples/asr" },
      { label: "文字识别", href: "/examples/ocr" }
    ]
  },
  {
    label: "工具",
    pages: [
      { label: "富编辑器", href: "/components/editor" },
      { label: "代码编辑器", href: "/examples/code-editor" },
      { label: "流程图", href: "/examples/react-flow" },
      { label: "无限画布", href: "/examples/canvas" },
      { label: "拖拽看板", href: "/examples/kanban" },
      { label: "数据表格", href: "/examples/data-table" },
      { label: "命令面板", href: "/examples/command-palette" },
      { label: "PDF 预览", href: "/examples/pdf" },
      { label: "国际化", href: "/examples/i18n" }
    ]
  },
  {
    label: "Three.js",
    pages: [
      { label: "总览", href: "/examples/threejs" },
      { label: "粒子渲染", href: "/examples/threejs/particles" },
      { label: "高清材质", href: "/examples/threejs/assets" },
      { label: "视频纹理", href: "/examples/threejs/assets?tab=video" },
      { label: "全球视图", href: "/examples/threejs/globe" },
      { label: "多视口场景", href: "/examples/threejs/demo" },
      { label: "Fiber 原理", href: "/examples/threejs/fiber" },
      { label: "线条描边", href: "/examples/threejs/meshline" }
    ]
  }
]

const activeClass = "font-medium text-foreground underline underline-offset-4"
const inactiveClass = "text-muted-foreground hover:text-foreground"

/** 当前路径命中菜单内任一页面（含其子路径）即视为激活 */
function isMenuActive(pathname: string, pages: NavPage[]): boolean {
  return pages.some((p) => pathname === p.href || pathname.startsWith(`${p.href}/`))
}

function PageItems({ pages }: { pages: NavPage[] }) {
  return pages.map((p) => (
    <DropdownMenuItem key={p.href}>
      <Link href={p.href} className="w-full cursor-pointer">
        {p.label}
      </Link>
    </DropdownMenuItem>
  ))
}

function NavMenu({ menu, pathname }: { menu: NavMenuDef; pathname: string }) {
  const allPages = [
    ...menu.pages,
    ...(menu.extraPages ?? []),
    ...(menu.submenus ?? []).flatMap((s) => s.pages)
  ]
  const active = isMenuActive(pathname, allPages)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex items-center gap-1 px-2 py-1 text-sm transition-colors",
          active ? activeClass : inactiveClass
        )}
      >
        {menu.label}
        <ChevronDown className="h-3 w-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <PageItems pages={menu.pages} />
        {menu.extraPages && <DropdownMenuSeparator />}
        {menu.extraPages && <PageItems pages={menu.extraPages} />}
        {menu.submenus?.map((sub) => (
          <DropdownMenuSub key={sub.label}>
            <DropdownMenuSubTrigger>{sub.label}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <PageItems pages={sub.pages} />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function AuthButton() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  if (isAuthenticated) {
    return (
      <Button
        variant="outline"
        size="sm"
        nativeButton={false}
        render={<Link href={paths.studio.root} />}
      >
        进入工作区
      </Button>
    )
  }
  return (
    <Button
      variant="outline"
      size="sm"
      nativeButton={false}
      render={<Link href={paths.auth.login} />}
    >
      登录
    </Button>
  )
}

export function DevHeader() {
  const pathname = usePathname()
  const isOffset = useScrollOffset()

  return (
    <header
      className={cn(
        "sticky top-0 z-50 flex h-12 items-center transition-all duration-200",
        isOffset ? "bg-background/80 shadow-sm backdrop-blur-md" : "bg-background/95 backdrop-blur"
      )}
    >
      <div className="flex w-full items-center gap-4 px-4">
        {/* Brand */}
        <Brand size="sm" />
        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-muted-foreground text-xs">
          dev
        </span>

        <Separator orientation="vertical" className="h-4" />

        {/* 导航 */}
        <nav className="flex items-center gap-1">
          {/* 全部：示例库总览 */}
          <Link
            href="/examples"
            className={cn(
              "px-2 py-1 text-sm transition-colors",
              pathname === "/examples" ? activeClass : inactiveClass
            )}
          >
            全部
          </Link>

          {navMenus.map((menu) => (
            <NavMenu key={menu.label} menu={menu} pathname={pathname} />
          ))}
        </nav>

        <div className="flex-1" />

        {/* 主题切换 */}
        <ThemeToggle />

        {/* 主题设置 */}
        <SettingsButton />

        {/* 登录状态 */}
        <AuthButton />
      </div>
    </header>
  )
}
