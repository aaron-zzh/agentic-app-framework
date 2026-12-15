/**
 * 导航二级面板：导航区的子槽，改为从导航右侧弹出的滚动列表，不占用布局。
 * 弹出层与被点的导航项垂直对齐（超出屏幕时贴边），左缘有一个小三角指向它；
 * 底板同 Studio 的弹窗：半透明 popover 底色叠一层紫到靛的淡渐变，加轻微模糊。
 * 渲染导航中打开的目录文档：一次显示五项，弧形排列、中间抬高，每项是不透明的无边框卡片（见 DirectoryWheel）；
 * 点击卡片在工作区的焦点画板打开并关闭列表。点击空白处、右击空白处、按 Esc 或再点一次导航项都会关闭；
 * 遮罩从导航右缘开始，不挡住导航，可直接切换到另一个目录。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { useSdocDoc } from "@/features/sdoc/data/queries"
import { DirectoryWheel } from "@/features/sdoc/directory/DirectoryWheel"
import { isDirectoryContent } from "@/features/sdoc/runtime/structure"
import { useOpenDoc } from "@/features/sdoc/workspace/use-open-doc"
import { cn } from "@/lib/utils"
import { useCockpitStore } from "../shell/store"

/** 导航展开与收起时的宽度（px），与 CockpitNav 一致 */
const NAV_WIDTH = 180
const NAV_COLLAPSED_WIDTH = 64
/** 弹出层与导航的间距（px），小三角在其中 */
const GAP = 6
/** 弹出层距屏幕上下边的最小距离（px） */
const EDGE = 8
/** 小三角的半高（px），与圆角之间的最小距离 */
const CARET_HALF = 10
const CARET_MARGIN = 28

/** 与 Studio 弹窗（popover、下拉菜单）相同的渐变底色 */
const POPUP_BACKGROUND =
  "[background:linear-gradient(135deg,color-mix(in_oklch,var(--color-violet-500)_6%,transparent),transparent_50%,color-mix(in_oklch,var(--color-indigo-500)_6%,transparent)),color-mix(in_oklch,var(--color-popover)_80%,transparent)]"

export function CockpitNavPanel() {
  const navPanel = useCockpitStore((s) => s.navPanel)
  const navCollapsed = useCockpitStore((s) => s.navCollapsed)
  const closeNavPanel = useCockpitStore((s) => s.closeNavPanel)
  const { data: dir } = useSdocDoc(navPanel)
  const openDoc = useOpenDoc()
  const open = navPanel !== null
  const popupRef = useRef<HTMLElement>(null)
  // top：弹出层上沿；caret：小三角距上沿的位置，找不到导航项时为 null（不画三角，垂直居中）
  const [place, setPlace] = useState<{ top: number; caret: number | null } | null>(null)

  // 与被点的导航项垂直对齐，超出屏幕时贴边，小三角仍指向导航项
  const measure = useCallback(() => {
    const popup = popupRef.current
    if (!popup || !navPanel) return
    const height = popup.offsetHeight
    const anchor = document.querySelector<HTMLElement>(`[data-nav-ref="${navPanel}"]`)
    const rect = anchor?.getBoundingClientRect()
    const anchorY = rect ? rect.top + rect.height / 2 : window.innerHeight / 2
    const maxTop = Math.max(EDGE, window.innerHeight - height - EDGE)
    const top = Math.min(Math.max(anchorY - height / 2, EDGE), maxTop)
    const caret = rect
      ? Math.min(
          Math.max(anchorY - top, CARET_MARGIN),
          Math.max(CARET_MARGIN, height - CARET_MARGIN)
        )
      : null
    setPlace({ top, caret })
  }, [navPanel])

  // 打开、切换目录、导航折叠、内容高度或窗口大小变化时重新对齐
  // biome-ignore lint/correctness/useExhaustiveDependencies: navCollapsed 变化后导航项位置需要重新测量
  useLayoutEffect(() => {
    if (!open) {
      setPlace(null)
      return
    }
    measure()
    const popup = popupRef.current
    const observer = popup ? new ResizeObserver(measure) : null
    if (popup) observer?.observe(popup)
    window.addEventListener("resize", measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [open, measure, navCollapsed])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeNavPanel()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [open, closeNavPanel])

  if (!open) return null
  const left = navCollapsed ? NAV_COLLAPSED_WIDTH : NAV_WIDTH

  return (
    <>
      {/* 透明遮罩：点击或右击空白处关闭 */}
      <button
        type="button"
        aria-label="关闭列表"
        tabIndex={-1}
        className="fixed inset-y-0 right-0 z-30 cursor-default"
        style={{ left }}
        onClick={closeNavPanel}
        onContextMenu={(e) => {
          e.preventDefault()
          closeNavPanel()
        }}
      />
      <aside
        ref={popupRef}
        aria-label={dir?.title ?? "目录"}
        className={cn(
          "fixed z-30 flex flex-col items-center gap-2 rounded-3xl px-6 py-3 shadow-xl backdrop-blur-md transition-[left] duration-200",
          POPUP_BACKGROUND
        )}
        // 测量完成前先隐藏，避免从 0 位置闪现
        style={{ left: left + GAP, top: place?.top ?? 0, visibility: place ? "visible" : "hidden" }}
      >
        {place?.caret != null && (
          <span
            aria-hidden="true"
            className="absolute -left-2.5 size-0 border-y-[10px] border-y-transparent border-r-[10px] border-r-popover/80"
            style={{ top: place.caret - CARET_HALF }}
          />
        )}
        {dir && isDirectoryContent(dir.content) && (
          <DirectoryWheel
            content={dir.content}
            onOpen={(doc) => {
              openDoc(doc.uid)
              closeNavPanel()
            }}
          />
        )}
        {dir && !isDirectoryContent(dir.content) && (
          <p className="rounded-2xl bg-card px-3 py-2 text-destructive text-xs shadow">
            目录文档内容格式有误
          </p>
        )}
      </aside>
    </>
  )
}
