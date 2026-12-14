/**
 * 画板宿主：画板头部（标题、种类、协作状态、视图切换、更多菜单）与内容区。
 * 打开文档时订阅该文档的协作通道；内容交给渲染引擎（当前为占位，DocSurface 接入后替换）；
 * 焦点画板接收命令总线投递的指令；右击或长按画板按上下文弹出环形工具菜单（输入框内保留浏览器菜单）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { MoreHorizontal } from "lucide-react"
import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import { useSdocApps, useSdocDoc } from "../data/queries"
import type { CollabStatus } from "../runtime/collab"
import type { SdocCommand } from "../runtime/command-bus"
import { RenderEngine } from "../runtime/RenderEngine"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { useCollabChannel } from "../runtime/use-collab-channel"
import { type RadialMenuMode, useRadialMenuStore } from "../toolbox/radial-store"
import { useLongPress } from "../toolbox/use-long-press"
import type { WorkspaceBoard } from "./workspace-store"

/** 视图种类显示名 */
const VIEW_LABELS: Record<string, string> = {
  paged: "分页",
  outline: "大纲",
  sequence: "串联",
  "concept-map": "概念图",
  space3d: "三维"
}

/** 种类显示名 */
const KIND_LABELS: Record<string, string> = {
  document: "文档",
  template: "模板",
  space: "空间",
  knowledge: "知识点",
  annotation: "标注",
  widget: "组件",
  plugin: "插件",
  type: "类型"
}

/** 协作通道状态显示名与指示色 */
const COLLAB_LABELS: Record<CollabStatus, { label: string; dot: string }> = {
  idle: { label: "协作未接入", dot: "bg-muted-foreground/50" },
  connecting: { label: "连接中", dot: "bg-amber-500" },
  connected: { label: "协作中", dot: "bg-emerald-500" },
  disconnected: { label: "已断开", dot: "bg-destructive" }
}

interface BoardFrameProps {
  board: WorkspaceBoard
  focused: boolean
  onFocus: () => void
  onClose: () => void
}

export function BoardFrame({ board, focused, onFocus, onClose }: BoardFrameProps) {
  const { data: doc, isLoading } = useSdocDoc(board.docUid)
  const { data: apps = [] } = useSdocApps()
  const [view, setView] = useState<string | null>(null)
  const currentView = view ?? doc?.views[0] ?? null
  const channel = useCollabChannel(board.docUid)
  const { commands } = useSdocRuntime()
  const [lastCommand, setLastCommand] = useState<SdocCommand | null>(null)
  const openRadial = useRadialMenuStore((s) => s.open)
  // 上下文按优先级：文档种类 → 有文档 → 空画板
  const openRadialAt = (x: number, y: number, mode: RadialMenuMode) =>
    openRadial({
      x,
      y,
      boardId: board.id,
      contexts: doc ? [`kind:${doc.kind}`, "doc"] : ["empty"],
      mode
    })
  const longPress = useLongPress((x, y) => openRadialAt(x, y, "press"))

  useEffect(
    () =>
      commands.subscribe((command) => {
        const { target } = command
        const mine =
          target.kind === "focused"
            ? focused
            : target.kind === "board" && target.boardId === board.id
        if (mine) setLastCommand(command)
      }),
    [commands, focused, board.id]
  )

  return (
    <section
      aria-label={doc?.title ?? "空画板"}
      {...longPress}
      onPointerDown={(e) => {
        onFocus()
        longPress.onPointerDown(e)
      }}
      onFocus={onFocus}
      onContextMenu={(e) => {
        if (e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]")) {
          return
        }
        e.preventDefault()
        // 菜单已打开（如触屏长按后浏览器补发的 contextmenu）时不重复打开
        if (useRadialMenuStore.getState().request) return
        onFocus()
        openRadialAt(e.clientX, e.clientY, "sticky")
      }}
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card/60 backdrop-blur transition-colors",
        focused ? "border-primary/60 shadow-[0_0_0_1px_var(--color-primary)]" : "border-border"
      )}
    >
      <header className="flex h-10 shrink-0 items-center gap-2 border-b px-3">
        {isLoading ? (
          <Skeleton className="h-4 w-32" />
        ) : (
          <>
            <span className="truncate font-medium text-sm">{doc?.title ?? "空画板"}</span>
            {doc && (
              <Badge variant="outline" className="shrink-0">
                {doc.typeName ?? KIND_LABELS[doc.kind] ?? doc.kind}
              </Badge>
            )}
          </>
        )}
        {channel && (
          <span
            className="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs"
            title={`协作通道 · ${channel.subscribers} 个画板订阅`}
          >
            <span className={cn("size-1.5 rounded-full", COLLAB_LABELS[channel.status].dot)} />
            {COLLAB_LABELS[channel.status].label}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          {doc && doc.views.length > 1 && currentView && (
            <ToggleGroup
              size="sm"
              value={[currentView]}
              onValueChange={(values: string[]) => {
                const next = values.find((item) => item !== currentView) ?? values.at(-1)
                if (next) setView(next)
              }}
              aria-label="视图"
            >
              {doc.views.map((v) => (
                <ToggleGroupItem key={v} value={v} className="h-7 px-2 text-xs">
                  {VIEW_LABELS[v] ?? v}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="画板操作"
              className={buttonVariants({ variant: "ghost", size: "icon" })}
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {doc && (
                <>
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>用应用打开</DropdownMenuLabel>
                    {apps
                      .filter((app) => !app.href)
                      .slice(0, 5)
                      .map((app) => (
                        <DropdownMenuItem key={app.key} disabled>
                          {app.name}
                        </DropdownMenuItem>
                      ))}
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onClick={onClose}>关闭画板</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        {doc ? (
          <RenderEngine
            source={{ kind: "version", doc }}
            view={currentView}
            mode="browse"
            lastCommand={lastCommand}
          />
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>空画板</EmptyTitle>
              <EmptyDescription>从左侧导航打开一份文档</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </section>
  )
}
