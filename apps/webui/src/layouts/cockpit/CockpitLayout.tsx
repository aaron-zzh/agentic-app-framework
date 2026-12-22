/**
 * 数字座舱外壳：只提供基础设施（入口、运行时、插槽、分区），各插槽挂载的模块由应用结构文档决定。
 * 主题与工作台（/dashboard）一致：跟随全站亮暗设置与用户选的主题色。
 *
 * 分区：导航区（顶栏、导航、导航二级面板）、主区域、右栏（aside）、底栏（panel）、浮层。
 * 导航二级面板是从导航右侧弹出的滚动列表，不占布局；右栏、底栏可拖动分隔条调整大小，双击分隔条恢复默认，拖到最小以下收起；
 * 大小与范围取自结构文档的 regions，未写的用外壳默认值；拖动后的布局本地保存。
 * 剪辑编辑（AAF-145 12-20 修订）：外壳 store 的 clipEditing 请求经面板句柄应用——进入时记下右栏、底栏状态并展开、右栏宽设为 300px、按请求设底栏高度，退出时恢复。
 * 没有挂模块的区域不渲染；右栏与底栏默认收起，底栏收起后在主区域底部留展开把手，切换画板时在把手上方临时显示当前文档名称。导航与顶栏的布局、收起方式同 Studio。右栏宽度与底栏高度写入 CSS 变量，供浮层（助理按钮）避让。
 * 底栏上方居中常驻全局任务岛（JobIsland），显示智能文档异步任务。
 * 右栏与底栏以容器组件 SenseContainer 承载，右击按 region:aside、region:panel 上下文弹出环形工具菜单。
 * 组织上下文就绪前显示启动页，失败时可重试；查询视角为 own（个人工作台，同 Studio）。
 * 详见 docs/design/sdoc/cockpit.md「分区」
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Activity } from "lucide-react"
import { type RefObject, useCallback, useEffect, useRef } from "react"
import {
  type PanelImperativeHandle,
  type PanelSize,
  useDefaultLayout,
  usePanelRef
} from "react-resizable-panels"
import { CollapseHandle } from "@/components/common/CollapseHandle"
import { SplashScreen } from "@/components/common/SplashScreen"
import { Button } from "@/components/ui/button"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { useAppStructure } from "@/features/sdoc/data/queries"
import { SdocDebugPanel } from "@/features/sdoc/debug/SdocDebugPanel"
import { GuideHost } from "@/features/sdoc/guide/GuideHost"
import { JobIsland } from "@/features/sdoc/jobs/JobIsland"
import { SDOC_DEBUG_ENABLED } from "@/features/sdoc/runtime/debug-log"
import { SlotOutlet } from "@/features/sdoc/runtime/module-registry"
import { SdocRuntimeProvider } from "@/features/sdoc/runtime/SdocRuntimeProvider"
import type { RegionSize, ResizableRegionKey } from "@/features/sdoc/runtime/structure"
import { SenseContainer } from "@/features/sdoc/sense-ui/widgets/container"
import { builtinSources } from "@/features/sdoc/sources/builtin-sources"
import { builtinViews } from "@/features/sdoc/views/builtin-views"
import { builtinWidgets } from "@/features/sdoc/widgets/builtin-widgets"
import { useActiveTasks } from "@/lib/api/rest/ai/task"
import { setBackendScope } from "@/lib/api/rest/backend-client"
import { useAuth } from "@/lib/auth/use-auth"
import { useHydrated } from "@/lib/hooks/use-hydrated"
import { useOrgStore } from "@/lib/store/org-store"
import { type ClipEditingRequest, useCockpitStore } from "../../features/sdoc/shell/store"
import { CockpitEntryGate } from "./CockpitEntryGate"
import { CockpitShellCommands } from "./CockpitShellCommands"
import { cockpitModules } from "./cockpit-modules"
import { FocusDocNotice } from "./FocusDocNotice"

/** 结构文档未写 regions 时的外壳默认值 */
const REGION_DEFAULTS: Record<ResizableRegionKey, RegionSize> = {
  aside: { defaultSize: "288px", minSize: "240px", maxSize: "480px" },
  panel: { defaultSize: "200px", minSize: "120px", maxSize: "50%" }
}

/** 主区域至少保留的宽高 */
const MAIN_MIN_SIZE = "40%"
/** MAIN_MIN_SIZE 的比例值，用于计算剪辑时底栏的可用高度 */
const MAIN_MIN_RATIO = 0.4

/**
 * 可收起区域：开合状态与面板同步。
 * 外部切换（按钮、工具箱）时收起或展开面板；拖到最小以下收起或拖出时回写开合状态。
 * cssVar 不为空时把当前像素大小写到外壳根节点，供浮层避让。
 */
function useRegion(
  open: boolean,
  setOpen: (open: boolean) => void,
  root: RefObject<HTMLDivElement | null>,
  cssVar?: string
) {
  const panelRef = usePanelRef()

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    if (open && panel.isCollapsed()) panel.expand()
    else if (!open && !panel.isCollapsed()) panel.collapse()
  }, [open, panelRef])

  const onResize = useCallback(
    (size: PanelSize) => {
      if (cssVar) root.current?.style.setProperty(cssVar, `${size.inPixels}px`)
      setOpen(size.inPixels > 0)
    },
    [cssVar, root, setOpen]
  )

  return { panelRef, onResize }
}

/** 一个区域进入剪辑前的状态：是否展开与像素大小 */
interface RegionSnapshot {
  open: boolean
  sizePx: number
}

/** 剪辑时底栏的高度范围（像素）；上限之外还受底栏 maxSize 与主区域最小高度约束（由面板库校验） */
const CLIP_PANEL_MIN_PX = 160
const CLIP_PANEL_MAX_PX = 480
/** 剪辑时右栏的宽度（像素，12-20 修订三）；仍受右栏 minSize / maxSize 约束（由面板库校验） */
const CLIP_ASIDE_PX = 300

function snapshotOf(panel: PanelImperativeHandle | null): RegionSnapshot | null {
  if (!panel) return null
  return { open: !panel.isCollapsed(), sizePx: panel.getSize().inPixels }
}

function restoreRegion(panel: PanelImperativeHandle | null, saved: RegionSnapshot | null) {
  if (!panel || !saved) return
  if (saved.open) panel.resize(saved.sizePx)
  else if (!panel.isCollapsed()) panel.collapse()
}

/**
 * 剪辑编辑的外壳重置与恢复（AAF-145 12-20 修订）：
 * 请求由空变为非空时记下右栏与底栏当前的开合与大小，展开右栏并设为 CLIP_ASIDE_PX 宽、展开底栏并设为请求高度（按范围与可用高度收紧）；
 * 请求期间高度变化（如开关数字人轨道）再设一次；请求变回空时恢复进入前的状态。
 * 开合状态经各面板的 onResize 回写外壳 store，不另行写入。
 */
function useClipEditingShell(
  request: ClipEditingRequest | null,
  asideRef: RefObject<PanelImperativeHandle | null>,
  panelRef: RefObject<PanelImperativeHandle | null>,
  mainRef: RefObject<HTMLElement | null>
) {
  const saved = useRef<{ aside: RegionSnapshot | null; panel: RegionSnapshot | null } | null>(null)
  // 右栏宽度待重置：进入时置位，下一帧应用后清除；效果重跑（含开发模式的双调用）取消上一帧时不丢失
  const asidePending = useRef(false)
  useEffect(() => {
    const aside = asideRef.current
    const panel = panelRef.current
    if (!request) {
      const previous = saved.current
      saved.current = null
      asidePending.current = false
      if (!previous) return
      restoreRegion(aside, previous.aside)
      restoreRegion(panel, previous.panel)
      return
    }
    const entering = !saved.current
    if (entering) {
      saved.current = { aside: snapshotOf(aside), panel: snapshotOf(panel) }
      asidePending.current = true
    }
    const asideCollapsed = aside?.isCollapsed() ?? false
    const panelCollapsed = panel?.isCollapsed() ?? false
    if (asideCollapsed) aside?.expand()
    if (panelCollapsed) panel?.expand()
    if (!panel) return
    // 可用高度：主区域与底栏所在列的高度减去主区域至少保留的部分
    const columnPx = (mainRef.current?.clientHeight ?? 0) + panel.getSize().inPixels
    const availablePx = columnPx > 0 ? columnPx * (1 - MAIN_MIN_RATIO) : CLIP_PANEL_MAX_PX
    const target = Math.round(
      Math.min(Math.max(request.panelHeight, CLIP_PANEL_MIN_PX), CLIP_PANEL_MAX_PX, availablePx)
    )
    // 刚展开的面板在下一帧才完成布局，展开后立即 resize 会被展开时恢复的旧尺寸覆盖，故统一放到下一帧
    const frame = window.requestAnimationFrame(() => {
      // 进入剪辑时右栏宽度也重置（12-20 修订三）；剪辑期间只随轨道数重设底栏，不再动右栏
      if (asidePending.current && aside) {
        aside.resize(CLIP_ASIDE_PX)
        asidePending.current = false
      }
      panel.resize(target)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [request, asideRef, panelRef, mainRef])
}

function CockpitRegions({ children }: { children: React.ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const { data: structure } = useAppStructure()
  const slots = structure?.slots ?? {}
  const region = (key: ResizableRegionKey) => structure?.regions?.[key] ?? REGION_DEFAULTS[key]
  const has = (key: "aside" | "panel") => (slots[key]?.length ?? 0) > 0

  const asideOpen = useCockpitStore((s) => s.asideOpen)
  const setAsideOpen = useCockpitStore((s) => s.setAsideOpen)
  const panelOpen = useCockpitStore((s) => s.panelOpen)
  const setPanelOpen = useCockpitStore((s) => s.setPanelOpen)
  const { data: activeTasks } = useActiveTasks()
  const hasActiveTasks = (activeTasks?.length ?? 0) > 0

  const aside = useRegion(asideOpen, setAsideOpen, rootRef, "--cockpit-aside-width")
  const panel = useRegion(panelOpen, setPanelOpen, rootRef, "--cockpit-panel-height")
  const mainRef = useRef<HTMLElement>(null)
  const clipEditing = useCockpitStore((s) => s.clipEditing)
  useClipEditingShell(clipEditing, aside.panelRef, panel.panelRef, mainRef)

  const rowIds = ["main", ...(has("aside") ? ["aside"] : [])]
  const columnIds = ["body", ...(has("panel") ? ["panel"] : [])]
  const row = useDefaultLayout({
    id: "aaf-sdoc-cockpit-row",
    panelIds: rowIds,
    storage: localStorage
  })
  const column = useDefaultLayout({
    id: "aaf-sdoc-cockpit-column",
    panelIds: columnIds,
    storage: localStorage
  })

  return (
    <div ref={rootRef} className="flex h-screen w-full overflow-hidden bg-background">
      {/* 布局同 Studio：导航贴左通高，顶栏与各区域在其右侧 */}
      <SlotOutlet slot="nav" />
      <div className="flex min-w-0 flex-1 flex-col">
        <SlotOutlet slot="topbar" />
        <ResizablePanelGroup
          orientation="horizontal"
          defaultLayout={row.defaultLayout}
          onLayoutChanged={row.onLayoutChanged}
          className="min-h-0 flex-1"
        >
          <ResizablePanel id="main" minSize={MAIN_MIN_SIZE}>
            <ResizablePanelGroup
              orientation="vertical"
              defaultLayout={column.defaultLayout}
              onLayoutChanged={column.onLayoutChanged}
            >
              <ResizablePanel id="body" minSize={MAIN_MIN_SIZE}>
                <main ref={mainRef} className="relative h-full min-w-0">
                  {children}
                  {/* 底栏收起后在主区域底部留一个展开把手，有进行中的任务时带圆点 */}
                  {has("panel") && !panelOpen && <FocusDocNotice />}
                  {has("panel") && !panelOpen && (
                    <CollapseHandle
                      collapsed
                      onToggle={() => setPanelOpen(true)}
                      expandLabel="展开监控"
                      collapseLabel="收起监控"
                      placement="above"
                      icon={<Activity className="size-3" />}
                      dot={hasActiveTasks}
                    />
                  )}
                </main>
              </ResizablePanel>
              {has("panel") && (
                <>
                  <ResizableHandle />
                  <ResizablePanel
                    id="panel"
                    panelRef={panel.panelRef}
                    onResize={panel.onResize}
                    collapsible
                    collapsedSize={0}
                    {...region("panel")}
                  >
                    <SenseContainer
                      as="div"
                      contexts={["region:panel"]}
                      className="h-full bg-background/60 backdrop-blur"
                    >
                      <SlotOutlet slot="panel" />
                    </SenseContainer>
                  </ResizablePanel>
                </>
              )}
            </ResizablePanelGroup>
          </ResizablePanel>
          {has("aside") && (
            <>
              <ResizableHandle />
              <ResizablePanel
                id="aside"
                panelRef={aside.panelRef}
                onResize={aside.onResize}
                collapsible
                collapsedSize={0}
                {...region("aside")}
              >
                <SenseContainer
                  as="aside"
                  contexts={["region:aside"]}
                  aria-label="属性"
                  className="flex h-full flex-col overflow-y-auto bg-background/60 backdrop-blur"
                >
                  <SlotOutlet slot="aside" />
                </SenseContainer>
              </ResizablePanel>
            </>
          )}
        </ResizablePanelGroup>
      </div>
      {/* 浮层放在根节点内，以便读取右栏宽度与底栏高度的 CSS 变量 */}
      <SlotOutlet slot="overlay" />
      {/* 全局任务岛：智能文档异步任务的进度、失败与完成，底栏上方居中 */}
      <JobIsland />
      {/* 导航二级面板：从导航右侧弹出，不占布局 */}
      <SlotOutlet slot="navPanel" />
      {/* 调试日志只在开发模式挂载 */}
      {SDOC_DEBUG_ENABLED && <SdocDebugPanel />}
    </div>
  )
}

export function CockpitLayout({ children }: { children: React.ReactNode }) {
  // 外壳、工作区状态与分区布局来自本地持久化，水合前只渲染背景，避免与服务端渲染结果不一致
  const hydrated = useHydrated()
  // 组织上下文由根布局的 AuthProvider 恢复；就绪前不渲染发请求的部件，避免请求缺少 X-Org-Id
  const orgStatus = useOrgStore((s) => s.status)
  const { ensureOrgContext } = useAuth()

  // 座舱是个人工作台场景，查询视角为 own（同 Studio）；从中后台跳转过来时需改回
  useEffect(() => {
    setBackendScope("own")
  }, [])

  if (!hydrated) return <div className="h-screen w-full bg-background" />
  if (orgStatus === "error") {
    return (
      <div className="flex h-screen items-center justify-center bg-background p-6">
        <div className="max-w-md space-y-3 text-center">
          <h1 className="font-semibold text-lg">工作区不可用</h1>
          <p className="text-muted-foreground text-sm">无法加载当前组织与工作区，请重试。</p>
          <Button type="button" onClick={() => void ensureOrgContext()}>
            重试
          </Button>
        </div>
      </div>
    )
  }
  if (orgStatus !== "ready") return <SplashScreen />

  return (
    <SdocRuntimeProvider
      modules={cockpitModules}
      widgets={builtinWidgets}
      views={builtinViews}
      sources={builtinSources}
    >
      <CockpitShellCommands />
      <CockpitEntryGate />
      <CockpitRegions>{children}</CockpitRegions>
      {/* 引导层在最顶层：向导与标记，经 shell.guide* 命令驱动 */}
      <GuideHost />
    </SdocRuntimeProvider>
  )
}
