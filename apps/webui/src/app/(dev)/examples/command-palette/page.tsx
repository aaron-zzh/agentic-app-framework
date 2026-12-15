"use client"

/**
 * 命令面板示例页——cmdk（项目封装见 components/ui/command）
 * 路由：/examples/command-palette
 * 演示：Ctrl/⌘ + K 唤起弹窗、页面跳转、主题切换、操作命令、内嵌常驻面板
 * @author AaronZZH & Kiro
 */

import { FileText, Link2, Monitor, Moon, Sun } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { PageContainer } from "@/components/common/PageContainer"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut
} from "@/components/ui/command"
import { TypographyH1, TypographyMuted } from "@/components/ui/typography"

const PAGES = [
  { label: "全部示例", href: "/examples", keywords: ["首页", "总览"] },
  { label: "数据表格", href: "/examples/data-table", keywords: ["table", "虚拟滚动"] },
  { label: "拖拽看板", href: "/examples/kanban", keywords: ["dnd", "拖拽"] },
  { label: "代码编辑器", href: "/examples/code-editor", keywords: ["monaco", "代码"] },
  { label: "React Query", href: "/examples/react-query", keywords: ["缓存", "请求"] },
  { label: "流程图", href: "/examples/react-flow", keywords: ["flow", "节点"] },
  { label: "无限画布", href: "/examples/canvas", keywords: ["tldraw", "画板"] },
  { label: "图片优化", href: "/examples/next-image", keywords: ["image", "图片"] }
]

/** 面板内容：弹窗与内嵌两种形态共用。onDone 在命令执行后调用（弹窗用来关闭自己） */
function PaletteContent({ onDone }: { onDone: () => void }) {
  const router = useRouter()
  const { setTheme } = useTheme()

  const run = (action: () => void) => () => {
    action()
    onDone()
  }

  return (
    <>
      <CommandInput placeholder="输入命令或搜索页面…" />
      <CommandList>
        <CommandEmpty>没有匹配的命令</CommandEmpty>
        <CommandGroup heading="页面">
          {PAGES.map((page) => (
            <CommandItem
              key={page.href}
              value={page.label}
              keywords={page.keywords}
              onSelect={run(() => router.push(page.href))}
            >
              <FileText />
              {page.label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="主题">
          <CommandItem value="浅色模式" onSelect={run(() => setTheme("light"))}>
            <Sun />
            浅色模式
          </CommandItem>
          <CommandItem value="深色模式" onSelect={run(() => setTheme("dark"))}>
            <Moon />
            深色模式
          </CommandItem>
          <CommandItem value="跟随系统" onSelect={run(() => setTheme("system"))}>
            <Monitor />
            跟随系统
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="操作">
          <CommandItem
            value="复制当前链接"
            onSelect={run(() => {
              void navigator.clipboard.writeText(window.location.href)
              toast.success("已复制当前链接")
            })}
          >
            <Link2 />
            复制当前链接
            <CommandShortcut>⌘C</CommandShortcut>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </>
  )
}

export default function CommandPaletteExamplePage() {
  const [open, setOpen] = useState(false)

  // 全局快捷键：Ctrl/⌘ + K 切换面板
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <PageContainer maxWidth="md">
      <div className="mb-6 space-y-2">
        <TypographyH1>命令面板</TypographyH1>
        <TypographyMuted>
          cmdk 提供模糊搜索与键盘导航：上下键选择，回车执行，Esc 关闭。搜索支持关键词，例如输入
          monaco 可找到代码编辑器。
        </TypographyMuted>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>弹窗形态</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-3">
            <Button onClick={() => setOpen(true)}>打开命令面板</Button>
            <TypographyMuted className="text-xs">或按 Ctrl / ⌘ + K</TypographyMuted>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>内嵌形态</CardTitle>
          </CardHeader>
          <CardContent>
            <Command className="rounded-lg border">
              <PaletteContent onDone={() => undefined} />
            </Command>
          </CardContent>
        </Card>
      </div>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="命令面板"
        description="搜索页面或执行命令"
      >
        <PaletteContent onDone={() => setOpen(false)} />
      </CommandDialog>
    </PageContainer>
  )
}
