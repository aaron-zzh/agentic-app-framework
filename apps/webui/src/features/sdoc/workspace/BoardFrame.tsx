/**
 * 画板宿主：画板头部（标题、协作状态、视图切换、更多菜单）与内容区。
 * 视图切换以图标呈现，头部窄于 24rem 时隐藏；更多菜单（BoardMenu）汇集所有画板都支持的操作，包括切换视图与模式。
 * 头部不显示文档的种类或类型（文件夹与普通文档对用户不作区分），类型在属性区查看。
 * 画板以容器组件 SenseContainer 为基础：右击或长按按上下文（文档种类 → doc → board，空画板为 empty → board）弹出环形工具菜单。
 * 打开文档时订阅该文档的协作通道，并记本人打开（markSdocDocOpened，读取本身不记）；内容交给渲染引擎（中间实现，DocSurface 接入后替换），有内容的文档可切换到源码视图；
 * 焦点画板接收命令总线投递的指令。
 * 全屏（更多菜单）：画板铺满窗口，盖住导航区与其他区域，头部隐藏；鼠标移动（触屏轻点）时右上角垂下拉绳开关（sense.pull-cord），静止后收起，拉一下或按 Esc 退出。
 * 全屏是外壳界面状态（useCockpitStore.fullscreenBoard），不持久化。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Upload } from "lucide-react"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import { useMarkSdocDocOpened, useSdocDoc, useViewDef } from "../data/queries"
import type { CollabStatus } from "../runtime/collab"
import type { SdocCommand } from "../runtime/command-bus"
import { getSdocIcon } from "../runtime/icons"
import { defaultViewOf, RenderEngine, viewsOf } from "../runtime/RenderEngine"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { useCollabChannel } from "../runtime/use-collab-channel"
import { gestureCamera } from "../sense-ui/gesture/gesture-camera"
import { isGestureKey } from "../sense-ui/gesture/gesture-keys"
import { SenseContainer } from "../sense-ui/widgets/container"
import { EmptyState } from "../sense-ui/widgets/empty-state"
import { PullCord } from "../sense-ui/widgets/pull-cord"
import { SaveStatus } from "../sense-ui/widgets/save-status"
import { useCockpitStore } from "../shell/store"
import { BoardMenu, type BoardMode } from "./BoardMenu"
import { BoardIdContext } from "./board-context"
import { useBoardOpenIntent, useBoardOpenIntentStore } from "./board-open-intent"
import { useSaveStatus } from "./use-save-status"
import type { WorkspaceBoard } from "./workspace-store"

/** 协作通道状态显示名与指示色 */
const COLLAB_LABELS: Record<CollabStatus, { label: string; dot: string }> = {
  idle: { label: "协作未接入", dot: "bg-muted-foreground/50" },
  connecting: { label: "连接中", dot: "bg-amber-500" },
  connected: { label: "协作中", dot: "bg-emerald-500" },
  disconnected: { label: "已断开", dot: "bg-destructive" }
}

/** 全屏时鼠标静止多久后收起灯绳 */
const CORD_IDLE_MS = 2500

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
  // 画板真正显示了文档才记「打开」（供「最近」分区排序）；导航、预览与摘要读取不记
  const { mutate: markOpened } = useMarkSdocDocOpened()
  const shownUid = doc?.uid ?? null
  useEffect(() => {
    if (shownUid) markOpened(shownUid)
  }, [shownUid, markOpened])
  // 用户选的视图只对当时打开的那份文档有效；换文档后用新文档的默认视图（打开意图指定了视图时用它，见 board-open-intent）
  const [choice, setChoice] = useState<{ docUid: string | null; view: string } | null>(null)
  const views = doc ? viewsOf(doc) : []
  const intent = useBoardOpenIntent(board.id, board.docUid)
  const chosen = choice && choice.docUid === board.docUid ? choice.view : (intent?.view ?? null)
  const currentView = chosen && views.includes(chosen) ? chosen : doc ? defaultViewOf(doc) : null
  const setView = (next: string) => setChoice({ docUid: board.docUid, view: next })
  // 画板换了别的文档，打开意图即作废
  const staleIntent = useBoardOpenIntentStore((s) => {
    const stored = s.intents[board.id]
    return stored !== undefined && stored.docUid !== board.docUid
  })
  const clearIntent = useBoardOpenIntentStore((s) => s.clear)
  useEffect(() => {
    if (staleIntent) clearIntent(board.id)
  }, [staleIntent, clearIntent, board.id])
  // 模式同样只对当时打开的文档有效，换文档后回到预览
  const [modeChoice, setModeChoice] = useState<{ docUid: string | null; mode: BoardMode } | null>(
    null
  )
  const currentMode: BoardMode =
    modeChoice && modeChoice.docUid === board.docUid ? modeChoice.mode : "browse"
  const setMode = (next: BoardMode) => setModeChoice({ docUid: board.docUid, mode: next })
  const channel = useCollabChannel(board.docUid)
  // 保存状态：本文档最近一次保存与网络状态（sense.save-status）
  const saveStatus = useSaveStatus(doc?.uid ?? null, doc?.updatedAt)
  const { commands, views: runtimeViews } = useSdocRuntime()
  const [lastCommand, setLastCommand] = useState<SdocCommand | null>(null)
  const fullscreen = useCockpitStore((s) => s.fullscreenBoard === board.id)
  const setFullscreenBoard = useCockpitStore((s) => s.setFullscreenBoard)

  // 全屏时按 Esc 退出；画板关闭时一并退出
  useEffect(() => {
    if (!fullscreen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) setFullscreenBoard(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [fullscreen, setFullscreenBoard])

  // 全屏时灯绳只在鼠标移动后浮现，静止 CORD_IDLE_MS 后收起，不挡内容；拖着绳子时一直显示
  const [cordShown, setCordShown] = useState(false)
  useEffect(() => {
    if (!fullscreen) {
      setCordShown(false)
      return
    }
    let timer = 0
    let holding = false
    const hideLater = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (!holding) setCordShown(false)
      }, CORD_IDLE_MS)
    }
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return
      setCordShown(true)
      hideLater()
    }
    const onDown = (event: PointerEvent) => {
      holding = true
      // 触屏没有悬停移动：轻点一下浮现
      if (event.pointerType === "touch") {
        setCordShown(true)
        hideLater()
      }
    }
    const onUp = () => {
      holding = false
      hideLater()
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerdown", onDown)
    window.addEventListener("pointerup", onUp)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerdown", onDown)
      window.removeEventListener("pointerup", onUp)
    }
  }, [fullscreen])
  useEffect(
    () => () => {
      if (useCockpitStore.getState().fullscreenBoard === board.id) setFullscreenBoard(null)
    },
    [board.id, setFullscreenBoard]
  )

  // 手势：只接受当前视图定义了指令的手势（视图定义文档的 gestures），转成该指令交给视图，并回报手势工具
  const { data: viewDef } = useViewDef(doc ? currentView : null)
  const gestureMap = useRef<Record<string, string> | undefined>(undefined)
  gestureMap.current = viewDef?.gestures

  useEffect(
    () =>
      commands.subscribe((command) => {
        const { target } = command
        const mine =
          target.kind === "focused"
            ? focused
            : target.kind === "board" && target.boardId === board.id
        if (!mine) return
        if (command.type === "gesture") {
          const gesture = command.payload?.gesture
          if (!isGestureKey(gesture)) return
          const mapped = gestureMap.current?.[gesture]
          gestureCamera.feedback({ gesture, accepted: Boolean(mapped), command: mapped })
          if (mapped) setLastCommand({ target, type: mapped, payload: { gesture } })
          return
        }
        setLastCommand(command)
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
        "flex h-full min-h-0 flex-col overflow-hidden",
        fullscreen
          ? "fade-in-0 zoom-in-95 fixed inset-0 z-[45] animate-in bg-background duration-200"
          : "rounded-xl border border-border bg-card/60 backdrop-blur"
      )}
    >
      {fullscreen && (
        // 灯绳从窗口上沿垂下，拉一下退出全屏；鼠标移动时浮现，静止一会儿后收起，收起时不可点
        <div
          className={cn(
            "absolute -top-14 right-4 z-10 transition-[opacity,translate] duration-500 ease-out",
            cordShown
              ? "translate-y-0 opacity-100"
              : "[&_*]:pointer-events-none! -translate-y-8 opacity-0"
          )}
        >
          <PullCord
            bare
            checked
            label="退出全屏"
            onCheckedChange={() => setFullscreenBoard(null)}
          />
        </div>
      )}
      <header
        className={cn(
          "group/board-header @container/board relative flex h-10 shrink-0 items-center gap-2 border-b px-3",
          fullscreen && "hidden"
        )}
      >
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
        {doc && <SaveStatus {...saveStatus} className="@sm/board:flex hidden" />}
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
            onFullscreen={() => setFullscreenBoard(board.id)}
            onClose={onClose}
          />
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        {doc ? (
          // 视图按画板 id 登记时钟等播放状态（AAF-145）
          <BoardIdContext.Provider value={board.id}>
            <RenderEngine
              source={{ kind: "version", doc }}
              view={currentView}
              mode={currentMode}
              lastCommand={lastCommand}
            />
          </BoardIdContext.Provider>
        ) : (
          // 空画板：新建（从模板新建，doc.new）或上传（导入，doc.import）；按下时画板已成为焦点，结果在本画板打开
          <EmptyState
            title="空画板"
            description="新建、上传或打开文档"
            primary={{
              label: "新建",
              onClick: () => commands.dispatch({ target: { kind: "focused" }, type: "doc.new" })
            }}
            secondary={{
              label: "上传",
              icon: <Upload />,
              onClick: () => commands.dispatch({ target: { kind: "focused" }, type: "doc.import" })
            }}
          />
        )}
      </div>
    </SenseContainer>
  )
}
