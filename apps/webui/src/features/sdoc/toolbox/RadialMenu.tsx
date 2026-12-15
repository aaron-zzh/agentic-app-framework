/**
 * 环形工具菜单：右击或长按画板时在指针处弹出圆盘，按方向选择工具，样式类似绘画软件的轮盘菜单。
 * 外观与选择方式改编自 Kokonut UI 的 Marking Menu（MIT，https://kokonutui.com/docs/navigation/marking-menu）：
 * 圆盘按工具数分扇区，选中扇区的底色以弹簧动画转向，中心显示工具名，圆心边缘的小点跟随指针。
 *
 * - 长按打开（press）：指针仍按着，拖向某个方向松开即选中；在中心松开则保持打开，改为点击选择。
 * - 右击打开（sticky）：移动指针瞄准，点击选中；点中心或圆盘外取消。
 * - 键盘：方向键转动、数字键直选、Enter 选中、Esc 关闭。
 * 工具按右击处的上下文从工具箱条目中选出（配置在结构文档的工具箱 radial 属性中）；
 * 指令投递到被右击的画板，外壳操作投递到外壳。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import {
  AnimatePresence,
  animate,
  domAnimation,
  LazyMotion,
  m,
  useMotionValue
} from "framer-motion"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { cn } from "@/lib/utils"
import { getSdocIcon } from "../runtime/icons"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { useRadialMenuStore } from "./radial-store"
import type { ToolboxGroup, ToolboxItem } from "./Toolbox"

/** 圆盘半径（px） */
const DISC = 112
/** 图标所在圆环半径 */
const RING = 78
/** 中心圆半径 */
const HUB = 30
/** 选中图标向外偏移 */
const LEAN = 7
/** 中心不选择任何工具的半径 */
const DEAD_ZONE = 24
/** 圆盘外这么远之内仍按方向选择，再远视为点空白 */
const REACH = DISC + 48
/** 一圈最多放的工具数 */
const MAX_ITEMS = 8
/** 打开后这段时间内的右击视为同一次手势（触屏长按会补发 contextmenu） */
const REOPEN_GUARD_MS = 800
const EASE_OUT = [0.23, 1, 0.32, 1] as const

const round = (n: number) => Math.round(n * 100) / 100

/** 指针相对中心的方向对应的条目序号，自正上方顺时针；在中心或太远返回 -1 */
function pick(dx: number, dy: number, count: number): number {
  const distance = Math.hypot(dx, dy)
  if (distance < DEAD_ZONE || distance > REACH) return -1
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90
  const step = 360 / count
  return Math.round((((angle % 360) + 360) % 360) / step) % count
}

/** 指向正上方、张角为 span 度的扇环路径 */
function sectorPath(span: number): string {
  const half = ((span / 2 - 1.5) * Math.PI) / 180
  const inner = HUB + 5
  const outer = DISC - 5
  const point = (r: number, a: number) => `${round(r * Math.sin(a))} ${round(-r * Math.cos(a))}`
  return [
    `M${point(inner, -half)}`,
    `L${point(outer, -half)}`,
    `A${outer} ${outer} 0 0 1 ${point(outer, half)}`,
    `L${point(inner, half)}`,
    `A${inner} ${inner} 0 0 0 ${point(inner, -half)}`,
    "Z"
  ].join(" ")
}

interface RadialMenuProps {
  groups: ToolboxGroup[]
  /** 上下文键 → 工具条目键 */
  radial: Record<string, string[]>
}

export function RadialMenu({ groups, radial }: RadialMenuProps) {
  const request = useRadialMenuStore((s) => s.request)
  const close = useRadialMenuStore((s) => s.close)
  const { commands } = useSdocRuntime()
  const menuId = useId()
  const aimRef = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState(-1)
  const selectedRef = useRef(-1)
  /** 长按打开后指针是否仍按着 */
  const pressingRef = useRef(false)
  // 选中扇区的底色转到所选方向，总是走短的一侧
  const wedge = useMotionValue(0)

  const itemsByKey = useMemo(
    () => new Map(groups.flatMap((group) => group.items).map((item) => [item.key, item])),
    [groups]
  )

  const items = useMemo<ToolboxItem[]>(() => {
    if (!request) return []
    const context = request.contexts.find((key) => radial[key]?.length)
    const keys = context ? radial[context] : []
    return keys
      .map((key) => itemsByKey.get(key))
      .filter((item): item is ToolboxItem => item !== undefined)
      .slice(0, MAX_ITEMS)
  }, [request, radial, itemsByKey])

  const count = items.length
  const step = count > 0 ? 360 / count : 360

  // 中心限制在视口内，靠边打开时整个圆盘仍可见
  const center = useMemo(() => {
    if (!request) return { x: 0, y: 0 }
    const pad = DISC + 8
    return {
      x: Math.min(Math.max(request.x, pad), window.innerWidth - pad),
      y: Math.min(Math.max(request.y, pad), window.innerHeight - pad)
    }
  }, [request])

  const select = useCallback((index: number) => {
    selectedRef.current = index
    setSelected(index)
  }, [])

  // 每次打开重置选中项
  useEffect(() => {
    if (request) select(-1)
  }, [request, select])

  useEffect(() => {
    if (selected < 0) return
    const from = wedge.get()
    const delta = ((((selected * step - from) % 360) + 540) % 360) - 180
    const controls = animate(wedge, from + delta, { type: "spring", stiffness: 520, damping: 36 })
    return () => controls.stop()
  }, [selected, step, wedge])

  const commit = useCallback(
    (index: number) => {
      const item = items[index]
      if (item && request) {
        const shell = item.command.startsWith("shell.")
        commands.dispatch({
          target: shell
            ? { kind: "shell" }
            : request.boardId
              ? { kind: "board", boardId: request.boardId }
              : { kind: "focused" },
          type: item.command,
          payload: item.payload
        })
      }
      close()
    },
    [items, request, commands, close]
  )

  /** 圆心边缘的小点指向指针，并按方向选中扇区 */
  const aim = useCallback(
    (clientX: number, clientY: number) => {
      const dx = clientX - center.x
      const dy = clientY - center.y
      const tick = aimRef.current
      if (tick) {
        const distance = Math.hypot(dx, dy)
        tick.style.opacity = distance >= DEAD_ZONE && distance <= REACH ? "1" : "0"
        tick.style.transform = `rotate(${Math.atan2(dy, dx) + Math.PI / 2}rad)`
      }
      const index = pick(dx, dy, count)
      if (index !== selectedRef.current) select(index)
    },
    [center, count, select]
  )

  // 指针移动与松开挂在 window 上：触屏长按时事件仍发往按下的画板，不经过遮罩层
  useEffect(() => {
    if (!request || count === 0) return
    pressingRef.current = request.mode === "press"
    const onPointerMove = (e: PointerEvent) => aim(e.clientX, e.clientY)
    const onPointerUp = (e: PointerEvent) => {
      if (!pressingRef.current) return
      pressingRef.current = false
      aim(e.clientX, e.clientY)
      // 长按后拖向某项松开即选中；在中心松开则保持打开，改为点击选择
      if (selectedRef.current >= 0) commit(selectedRef.current)
      else if (Math.hypot(e.clientX - center.x, e.clientY - center.y) > REACH) close()
    }
    window.addEventListener("pointermove", onPointerMove)
    window.addEventListener("pointerup", onPointerUp)
    return () => {
      window.removeEventListener("pointermove", onPointerMove)
      window.removeEventListener("pointerup", onPointerUp)
    }
  }, [request, count, center, aim, commit, close])

  useEffect(() => {
    if (!request || count === 0) return
    const onKeyDown = (e: KeyboardEvent) => {
      const index = selectedRef.current
      const digit = Number.parseInt(e.key, 10)
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault()
        select((index + 1 + count) % count)
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault()
        select(((index < 0 ? 0 : index) - 1 + count) % count)
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault()
        commit(index)
      } else if (e.key === "Escape" || e.key === "Tab") {
        e.preventDefault()
        close()
      } else if (digit >= 1 && digit <= count) {
        e.preventDefault()
        commit(digit - 1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [request, count, select, commit, close])

  if (!request || count === 0) return null

  const active = selected >= 0 ? items[selected] : undefined

  // 渲染到 body：顶栏的 backdrop-filter 会让 fixed 定位相对顶栏计算
  return createPortal(
    <LazyMotion features={domAnimation}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: 全屏遮罩只接住指针（点击选中或取消、右击关闭），键盘操作由 role="menu" 的圆盘处理 */}
      <div
        className="fixed inset-0 z-50 cursor-default touch-none select-none"
        onPointerDown={(e) => {
          // 点击打开后再点击选中；点中心或圆盘外取消
          if (pressingRef.current || e.button !== 0) return
          aim(e.clientX, e.clientY)
          commit(selectedRef.current)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          if (Date.now() - request.openedAt > REOPEN_GUARD_MS) close()
        }}
      >
        <AnimatePresence>
          <m.div
            key={request.openedAt}
            role="menu"
            id={menuId}
            aria-label="画板工具"
            aria-activedescendant={active ? `${menuId}-${active.key}` : undefined}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
            className="absolute"
            style={{
              left: center.x - DISC,
              top: center.y - DISC,
              width: DISC * 2,
              height: DISC * 2
            }}
          >
            <div className="absolute inset-0 rounded-full border bg-popover/95 shadow-xl backdrop-blur" />
            <m.div
              aria-hidden="true"
              className="absolute inset-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: selected >= 0 ? 1 : 0 }}
              transition={{ duration: 0.12 }}
              style={{ rotate: wedge }}
            >
              <svg
                aria-hidden="true"
                className="overflow-visible"
                width={DISC * 2}
                height={DISC * 2}
                viewBox={`${-DISC} ${-DISC} ${DISC * 2} ${DISC * 2}`}
              >
                <path className="fill-primary/15" d={sectorPath(step)} />
              </svg>
            </m.div>

            {items.map((item, index) => {
              const angle = ((index * step - 90) * Math.PI) / 180
              const cos = Math.cos(angle)
              const sin = Math.sin(angle)
              const isSelected = index === selected
              const Icon = getSdocIcon(item.icon)
              return (
                <m.div
                  key={item.key}
                  id={`${menuId}-${item.key}`}
                  role="menuitem"
                  aria-label={item.label}
                  initial={{ opacity: 0, x: round(cos * RING * 0.55), y: round(sin * RING * 0.55) }}
                  animate={{
                    opacity: 1,
                    x: round(cos * (RING + (isSelected ? LEAN : 0))),
                    y: round(sin * (RING + (isSelected ? LEAN : 0)))
                  }}
                  transition={{
                    type: "spring",
                    stiffness: 600,
                    damping: 34,
                    delay: request.mode === "press" ? index * 0.015 : 0
                  }}
                  className={cn(
                    "absolute top-1/2 left-1/2 -mt-5 -ml-5 flex size-10 items-center justify-center rounded-full transition-colors duration-150",
                    isSelected ? "text-primary" : "text-muted-foreground"
                  )}
                >
                  <Icon className="size-[18px]" strokeWidth={1.75} />
                </m.div>
              )
            })}

            {/* 中心显示所选工具名；边缘小点即时跟随指针，扇区底色随后转到位 */}
            <div
              className="absolute top-1/2 left-1/2 flex items-center justify-center rounded-full border bg-background"
              style={{ width: HUB * 2, height: HUB * 2, marginLeft: -HUB, marginTop: -HUB }}
            >
              <div
                ref={aimRef}
                className="absolute inset-0 opacity-0 transition-opacity duration-100"
              >
                <span className="absolute top-[3px] left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary" />
              </div>
              <AnimatePresence initial={false} mode="popLayout">
                <m.span
                  key={active?.key ?? "none"}
                  initial={{ opacity: 0, filter: "blur(2px)" }}
                  animate={{ opacity: 1, filter: "blur(0px)" }}
                  exit={{ opacity: 0, filter: "blur(2px)" }}
                  transition={{ duration: 0.12, ease: EASE_OUT }}
                  className="max-w-[52px] truncate text-center font-medium text-[11px] text-foreground"
                >
                  {active?.label ?? ""}
                </m.span>
              </AnimatePresence>
            </div>
          </m.div>
        </AnimatePresence>
      </div>
    </LazyMotion>,
    document.body
  )
}
