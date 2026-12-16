/**
 * 画板的「更多」菜单（头部末尾的三个点）：所有画板都支持的操作。
 * - 视图：文档注册的视图，带图标；头部宽度不够、图标切换隐藏时在这里切换；
 * - 模式：浏览（预览）与编辑，交给渲染引擎；
 * - 复制链接（文档的短路径 /sdoc/{短码}）、分享（待接入）、用应用打开（待接入）；
 * - 全屏：画板铺满窗口，拉灯绳或按 Esc 退出；
 * - 关闭画板。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { AppWindow, Eye, Link, Maximize2, MoreHorizontal, Pencil, Share2, X } from "lucide-react"
import { toast } from "sonner"
import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import type { SdocDocSummary } from "../data/fixtures"
import { useSdocApps } from "../data/queries"
import { getSdocIcon } from "../runtime/icons"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { docPath } from "./workspace-path"

export type BoardMode = "browse" | "edit"

interface BoardMenuProps {
  doc: SdocDocSummary | null
  views: string[]
  currentView: string | null
  onViewChange: (view: string) => void
  mode: BoardMode
  onModeChange: (mode: BoardMode) => void
  onFullscreen: () => void
  onClose: () => void
}

async function copyLink(doc: SdocDocSummary) {
  const url = `${window.location.origin}${docPath(doc.shortCode)}`
  try {
    await navigator.clipboard.writeText(url)
    toast.success("已复制链接", { description: url })
  } catch {
    toast.error("复制失败", { description: url })
  }
}

export function BoardMenu({
  doc,
  views,
  currentView,
  onViewChange,
  mode,
  onModeChange,
  onFullscreen,
  onClose
}: BoardMenuProps) {
  const { views: runtimeViews } = useSdocRuntime()
  const { data: apps = [] } = useSdocApps()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="画板操作"
        className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {doc && (
          <>
            {views.length > 0 && currentView && (
              <DropdownMenuGroup>
                <DropdownMenuLabel>视图</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={currentView} onValueChange={onViewChange}>
                  {views.map((view) => {
                    const registration = runtimeViews.get(view)
                    const Icon = getSdocIcon(registration?.icon ?? "square")
                    return (
                      <DropdownMenuRadioItem key={view} value={view}>
                        <Icon className="size-4" />
                        {registration?.label ?? view}
                      </DropdownMenuRadioItem>
                    )
                  })}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>模式</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={mode}
                onValueChange={(value: string) =>
                  onModeChange(value === "edit" ? "edit" : "browse")
                }
              >
                <DropdownMenuRadioItem value="browse">
                  <Eye className="size-4" />
                  预览
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="edit">
                  <Pencil className="size-4" />
                  编辑
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => void copyLink(doc)}>
                <Link className="size-4" />
                复制链接
              </DropdownMenuItem>
              <DropdownMenuItem disabled>
                <Share2 className="size-4" />
                分享（待接入）
              </DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <AppWindow className="size-4" />
                  用应用打开
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-44">
                  {apps
                    .filter((app) => !app.href)
                    .slice(0, 5)
                    .map((app) => (
                      <DropdownMenuItem key={app.key} disabled>
                        {app.name}
                      </DropdownMenuItem>
                    ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onClick={onFullscreen}>
          <Maximize2 className="size-4" />
          全屏
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onClose}>
          <X className="size-4" />
          关闭画板
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
