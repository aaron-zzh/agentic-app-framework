/**
 * 画板宿主：画板头部（标题、协作状态、视图切换、更多菜单）与内容区。
 * 视图切换以图标呈现，头部窄于 24rem 时隐藏；更多菜单（BoardMenu）汇集所有画板都支持的操作，包括切换视图与模式。
 * 头部不显示文档的种类或类型（文件夹与普通文档对用户不作区分），类型在属性区查看。
 * 画板以容器组件 SenseContainer 为基础：右击或长按按上下文（文档种类 → doc → board，空画板为 empty → board）弹出环形工具菜单。
 * 打开文档时订阅该文档的协作通道；内容交给渲染引擎（中间实现，DocSurface 接入后替换），有内容的文档可切换到源码视图；
 * 焦点画板接收命令总线投递的指令。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { type ReactNode, useEffect, useState } from "react"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import { useSdocDoc } from "../data/queries"
import type { CollabStatus } from "../runtime/collab"
import type { SdocCommand } from "../runtime/command-bus"
import { getSdocIcon } from "../runtime/icons"
import { defaultViewOf, RenderEngine, viewsOf } from "../runtime/RenderEngine"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { useCollabChannel } from "../runtime/use-collab-channel"
import { SenseContainer } from "../sense-ui/widgets/container"
import { BoardMenu, type BoardMode } from "./BoardMenu"
import type { WorkspaceBoard } from "./workspace-store"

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
  /** 自由排列中换位置的把手，放在头部左侧留白里，悬停头部时显示 */
  dragHandle?: ReactNode
}

export function BoardFrame({ board, focused, onFocus, onClose, dragHandle }: BoardFrameProps) {
  const { data: doc, isLoading } = useSdocDoc(board.docUid)
  // 用户选的视图只对当时打开的那份文档有效；换文档后用新文档的默认视图
  const [choice, setChoice] = useState<{ docUid: string | null; view: string } | null>(null)
  const views = doc ? viewsOf(doc) : []
  const chosen = choice && choice.docUid === board.docUid ? choice.view : null
  const currentView = chosen && views.includes(chosen) ? chosen : doc ? defaultViewOf(doc) : null
  const setView = (next: string) => setChoice({ docUid: board.docUid, view: next })
  // 模式同样只对当时打开的文档有效，换文档后回到预览
  const [modeChoice, setModeChoice] = useState<{ docUid: string | null; mode: BoardMode } | null>(
    null
  )
  const currentMode: BoardMode =
    modeChoice && modeChoice.docUid === board.docUid ? modeChoice.mode : "browse"
  const setMode = (next: BoardMode) => setModeChoice({ docUid: board.docUid, mode: next })
  const channel = useCollabChannel(board.docUid)
  const { commands, views: runtimeViews } = useSdocRuntime()
  const [lastCommand, setLastCommand] = useState<SdocCommand | null>(null)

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
    <SenseContainer
      aria-label={doc?.title ?? "空画板"}
      contexts={doc ? [`kind:${doc.kind}`, "doc", "board"] : ["empty", "board"]}
      boardId={board.id}
      docUid={doc?.uid}
      onPointerDown={onFocus}
      onFocus={onFocus}
      onContextMenu={onFocus}
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card/60 backdrop-blur"
      )}
    >
      <header className="group/board-header @container/board relative flex h-10 shrink-0 items-center gap-2 border-b px-3">
        {/* 换位置的把手放在左侧留白里，悬停头部或键盘聚焦时显示，不推开标题 */}
        {dragHandle && (
          <span className="absolute inset-y-0 left-0 flex items-center opacity-0 pointer-coarse:opacity-100 transition-opacity focus-within:opacity-100 group-hover/board-header:opacity-100">
            {dragHandle}
          </span>
        )}
        {/* 焦点画板用小圆点标记，不改变边框；未聚焦时占位透明，标题不跳动 */}
        <span
          role="img"
          aria-label={focused ? "焦点画板" : undefined}
          aria-hidden={!focused}
          title={focused ? "焦点画板" : undefined}
          className={cn(
            "size-1.5 shrink-0 rounded-full transition-colors",
            focused ? "bg-primary" : "bg-transparent"
          )}
        />
        {isLoading ? (
          <Skeleton className="h-4 w-32" />
        ) : (
          <span className="truncate font-medium text-sm">{doc?.title ?? "空画板"}</span>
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
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {/* 视图切换以图标呈现；头部窄于 24rem 时隐藏，改在「更多」菜单中切换 */}
          {views.length > 1 && currentView && (
            <ToggleGroup
              size="sm"
              value={[currentView]}
              onValueChange={(values: string[]) => {
                const next = values.find((item) => item !== currentView) ?? values.at(-1)
                if (next) setView(next)
              }}
              aria-label="视图"
              className="@sm/board:flex hidden"
            >
              {views.map((v) => {
                const registration = runtimeViews.get(v)
                const Icon = getSdocIcon(registration?.icon ?? "square")
                const label = registration?.label ?? v
                return (
                  <ToggleGroupItem
                    key={v}
                    value={v}
                    aria-label={label}
                    title={label}
                    className="size-7 p-0"
                  >
                    <Icon className="size-3.5" />
                  </ToggleGroupItem>
                )
              })}
            </ToggleGroup>
          )}
          <BoardMenu
            doc={doc ?? null}
            views={views}
            currentView={currentView}
            onViewChange={setView}
            mode={currentMode}
            onModeChange={setMode}
            onClose={onClose}
          />
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        {doc ? (
          <RenderEngine
            source={{ kind: "version", doc }}
            view={currentView}
            mode={currentMode}
            lastCommand={lastCommand}
          />
        ) : (
          <Empty className="h-full">
            <EmptyHeader>
              <EmptyTitle>空画板</EmptyTitle>
              <EmptyDescription>从左侧导航打开一份文档</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </SenseContainer>
  )
}
