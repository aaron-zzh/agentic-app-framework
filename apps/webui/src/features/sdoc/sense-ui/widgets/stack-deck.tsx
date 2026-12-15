/**
 * 卡片堆（基础交互件）：一叠卡片，拖走或甩出顶部卡片切换到下一张，左右按钮或方向键前后切换，点顶部卡片打开详情。
 * 改编自 Kokonut UI 的 Card Stack（Throw Deck，作者 @dorianbaffier，MIT 许可，https://kokonutui.com），
 * 去掉了演示用的卡片与插图，卡片由使用方传入；动画库用 webui 现有的 framer-motion（与 motion 同一套 API）。
 * 语义组件 sense.card-stack 在它之上展示条目列表。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "framer-motion"
import { ChevronLeft, ChevronRight, X } from "lucide-react"
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState
} from "react"
import { cn } from "@/lib/utils"

export interface DeckSpec {
  label: string
  value: string
}

export interface DeckCard {
  id: string
  title: string
  subtitle: string
  /** 卡片上铺满的插图 */
  art: ReactNode
  description: string
  specs: DeckSpec[]
  price?: string
}

export interface CardStackProps {
  cards: DeckCard[]
  /** 强调色：用于插图与主操作 */
  accent?: string
  /** 详情中主操作的文字 */
  actionLabel?: string
  onAction?: (card: DeckCard) => void
  /** 切换后顶部换成新卡片时调用 */
  onChange?: (card: DeckCard) => void
  className?: string
}

// ─── 物理 ───

// 每层的静止姿态：顶部的卡片放正，下面的保持固定倾斜，像手整理过的一叠
const TILTS = [0, -2, 1.5, -1]
const SLOT_Y = 9
const SLOT_SCALE = 0.035
const MAX_SLOT = TILTS.length - 1

// 拖动一整个卡片宽度时最多旋转的角度
const MAX_DRAG_ROTATION = 18
// 松手时速度（像素/毫秒）或距离（占卡片宽度的比例）超过阈值就甩出，否则弹回
const THROW_VELOCITY = 0.5
const THROW_DISTANCE = 0.35
// 移动小于它的点按视为打开卡片，不是拖动
const TAP_SLOP = 5
// 松手速度只取手势最后一段
const VELOCITY_WINDOW = 90

// 弹簧的刚度与阻尼（每秒）：归位略欠阻尼，用力松手能看到惯性；飞出更松，甩得越快飞得越远再折返
const HOME = { k: 420, c: 30 }
const FLIGHT = { k: 150, c: 15 }
const RETURN = { k: 240, c: 26 }

const TOP_Z = 1000

type Phase = "rest" | "drag" | "out" | "return"

interface Pose {
  x: number
  y: number
  r: number
  s: number
}

interface Body extends Pose {
  vx: number
  vy: number
  vr: number
  vs: number
  phase: Phase
  /** 甩出的卡片折返前飞向的位置 */
  out: Pose
  /** 甩出的单位方向 */
  dx: number
  dy: number
  /** 飞行中覆盖的层级 */
  z: number | null
  /** 到弧线顶点时换成的层级 */
  apexZ: number | null
}

interface Drag {
  pointerId: number
  index: number
  startX: number
  startY: number
  baseX: number
  baseY: number
  width: number
  /** 抓在上半部为 +1，下半部为 −1 */
  lever: number
  moved: boolean
  samples: { t: number; x: number; y: number }[]
}

function slotPose(depth: number): Pose {
  const d = Math.min(depth, MAX_SLOT)
  return { x: 0, y: d * SLOT_Y, r: TILTS[d] ?? 0, s: 1 - d * SLOT_SCALE }
}

function lerpPose(a: Pose, b: Pose, t: number): Pose {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    r: a.r + (b.r - a.r) * t,
    s: a.s + (b.s - a.s) * t
  }
}

function poseTransform({ x, y, r, s }: Pose) {
  return `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${r.toFixed(3)}deg) scale(${s.toFixed(4)})`
}

function makeBody(depth: number): Body {
  const pose = slotPose(depth)
  return {
    ...pose,
    vx: 0,
    vy: 0,
    vr: 0,
    vs: 0,
    phase: "rest",
    out: pose,
    dx: 1,
    dy: 0,
    z: null,
    apexZ: null
  }
}

function springAxis(
  value: number,
  velocity: number,
  target: number,
  spring: { k: number; c: number },
  dt: number
) {
  const accel = -spring.k * (value - target) - spring.c * velocity
  const v = velocity + accel * dt
  return [value + v * dt, v] as const
}

function stepBody(body: Body, target: Pose, dt: number) {
  let spring = HOME
  if (body.phase === "out") {
    spring = FLIGHT
  } else if (body.phase === "return") {
    spring = RETURN
  }
  // 分步计算，掉帧时刚性弹簧也保持稳定
  const steps = Math.max(1, Math.ceil(dt * 240))
  const h = dt / steps
  for (let i = 0; i < steps; i++) {
    ;[body.x, body.vx] = springAxis(body.x, body.vx, target.x, spring, h)
    ;[body.y, body.vy] = springAxis(body.y, body.vy, target.y, spring, h)
    ;[body.r, body.vr] = springAxis(body.r, body.vr, target.r, spring, h)
    ;[body.s, body.vs] = springAxis(body.s, body.vs, target.s, spring, h)
  }
}

function isSettled(body: Body, target: Pose) {
  return (
    Math.abs(body.x - target.x) < 0.1 &&
    Math.abs(body.y - target.y) < 0.1 &&
    Math.abs(body.r - target.r) < 0.02 &&
    Math.abs(body.s - target.s) < 0.0005 &&
    Math.abs(body.vx) + Math.abs(body.vy) < 2 &&
    Math.abs(body.vr) < 1 &&
    Math.abs(body.vs) < 0.01
  )
}

/** 沿 (ux, uy) 移动多远后，w×h 的卡片不再遮住牌堆 */
function clearance(w: number, h: number, ux: number, uy: number) {
  const along = Math.min(
    ux === 0 ? Number.POSITIVE_INFINITY : w / Math.abs(ux),
    uy === 0 ? Number.POSITIVE_INFINITY : h / Math.abs(uy)
  )
  return along + 24
}

function releaseVelocity(samples: Drag["samples"]) {
  const last = samples.at(-1)
  const first = samples.find((sample) => last && last.t - sample.t <= VELOCITY_WINDOW)
  if (!(first && last) || last.t - first.t < 8) {
    return { vx: 0, vy: 0 }
  }
  const dt = last.t - first.t
  return { vx: (last.x - first.x) / dt, vy: (last.y - first.y) / dt }
}

function cardState(phase: Phase) {
  if (phase === "drag") {
    return "drag"
  }
  return phase === "rest" ? "rest" : "fly"
}

// ─── 组件 ───

export function CardStack({
  cards,
  accent = "var(--color-primary)",
  actionLabel = "打开",
  onAction,
  onChange,
  className
}: CardStackProps) {
  const count = cards.length
  const [order, setOrder] = useState(() => cards.map((_, i) => i))
  const [openId, setOpenId] = useState<string | null>(null)
  const reduceMotion = useReducedMotion()

  const orderRef = useRef(order)
  const bodies = useRef<Body[]>(cards.map((_, i) => makeBody(i)))
  const nodes = useRef<(HTMLButtonElement | null)[]>([])
  const drag = useRef<Drag | null>(null)
  // 0～1：当前拖动离甩出还有多近，下面的卡片随之升起
  const progress = useRef(0)
  const raf = useRef(0)
  const last = useRef(0)
  const reduced = useRef(false)
  const suppressClick = useRef(false)
  const focusTop = useRef(false)
  const closeRef = useRef<HTMLButtonElement>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  reduced.current = reduceMotion === true

  const write = useCallback((index: number, depth: number) => {
    const node = nodes.current[index]
    const body = bodies.current[index]
    if (!(node && body)) {
      return
    }
    node.style.transform = poseTransform(body)
    node.style.zIndex = String(body.z ?? orderRef.current.length - depth)
    const state = cardState(body.phase)
    if (node.dataset.state !== state) {
      node.dataset.state = state
    }
  }, [])

  const targetFor = useCallback((body: Body, depth: number): Pose => {
    if (body.phase === "out") {
      return body.out
    }
    const pose = slotPose(depth)
    if (depth > 0 && progress.current > 0) {
      return lerpPose(pose, slotPose(depth - 1), progress.current * 0.6)
    }
    return pose
  }, [])

  const advance = useCallback(
    (index: number, depth: number, dt: number) => {
      const body = bodies.current[index]
      if (!body) {
        return false
      }
      if (body.phase === "drag") {
        write(index, depth)
        return true
      }
      if (reduced.current && body.phase === "out") {
        body.phase = "rest"
        body.z = null
      }
      const target = targetFor(body, depth)
      if (reduced.current) {
        Object.assign(body, target, { vx: 0, vy: 0, vr: 0, vs: 0 })
      } else {
        stepBody(body, target, dt)
      }
      // 弧线顶点：卡片停止外飞，在离开牌堆时换到新的层级，然后飞回
      if (body.phase === "out" && body.vx * body.dx + body.vy * body.dy <= 0) {
        body.phase = "return"
        body.z = body.apexZ
      }
      const settled = isSettled(body, target)
      if (settled && body.phase !== "out") {
        body.phase = "rest"
        body.z = null
      }
      write(index, depth)
      return !settled
    },
    [targetFor, write]
  )

  const tick = useCallback(
    (now: number) => {
      const dt = Math.min((now - last.current) / 1000, 1 / 30)
      last.current = now
      let active = false
      orderRef.current.forEach((index, depth) => {
        if (advance(index, depth, dt)) {
          active = true
        }
      })
      raf.current = active ? requestAnimationFrame(tick) : 0
    },
    [advance]
  )

  // 所有卡片停稳后循环休眠，任何移动卡片的操作都会唤醒它
  const kick = useCallback(() => {
    if (raf.current) {
      return
    }
    last.current = performance.now()
    raf.current = requestAnimationFrame(tick)
  }, [tick])

  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  // 换了一组卡片（数量不同）时，重新整理成一叠
  useEffect(() => {
    if (orderRef.current.length === count) {
      return
    }
    const next = Array.from({ length: count }, (_, i) => i)
    bodies.current = next.map((i) => makeBody(i))
    orderRef.current = next
    setOrder(next)
    setOpenId(null)
    kick()
  }, [count, kick])

  const commitOrder = useCallback(
    (next: number[]) => {
      orderRef.current = next
      setOrder(next)
      const top = cards[next[0] ?? 0]
      if (top) {
        onChangeRef.current?.(top)
      }
      kick()
    },
    [cards, kick]
  )

  // 把顶部卡片按 (vx, vy) 像素/毫秒甩出，它会回到牌堆底部；没有实际速度时用 (fx, fy) 作方向
  const throwTop = useCallback(
    (vx: number, vy: number, fx: number, fy: number) => {
      const current = orderRef.current
      const index = current[0]
      if (index === undefined || current.length < 2) {
        return
      }
      const body = bodies.current[index]
      const node = nodes.current[index]
      if (!body) {
        return
      }
      const speed = Math.hypot(vx, vy)
      const rawX = speed > 0.05 ? vx : fx
      const rawY = speed > 0.05 ? vy : fy
      const norm = Math.hypot(rawX, rawY) || 1
      const ux = rawX / norm
      const uy = rawY / norm
      const w = node?.offsetWidth ?? 256
      const h = node?.offsetHeight ?? 320
      const distance = clearance(w, h, ux, uy) + Math.min(speed * 50, 90)
      // 保留一定速度，慢而远的拖动也能明确甩出
      const launch = Math.max(speed, 0.9) * 1000
      body.phase = "out"
      body.dx = ux
      body.dy = uy
      body.out = {
        x: ux * distance,
        y: uy * distance,
        r: Math.max(-40, Math.min(40, body.r + ux * 26)),
        s: 1
      }
      body.vx = ux * launch
      body.vy = uy * launch
      body.vr += ux * launch * 0.05
      body.z = TOP_Z
      body.apexZ = null
      commitOrder([...current.slice(1), index])
    },
    [commitOrder]
  )

  // 底部卡片从左侧滑出，在顶点换到最上层，落下成为新的顶部卡片
  const bringBack = useCallback(() => {
    const current = orderRef.current
    const index = current.at(-1)
    if (index === undefined || current.length < 2) {
      return
    }
    const body = bodies.current[index]
    const node = nodes.current[index]
    if (!body) {
      return
    }
    const ux = -0.97
    const uy = -0.24
    const w = node?.offsetWidth ?? 256
    const h = node?.offsetHeight ?? 320
    const distance = clearance(w, h, ux, uy) + 20
    body.phase = "out"
    body.dx = ux
    body.dy = uy
    body.out = { x: ux * distance, y: uy * distance, r: -16, s: 1 }
    body.vx = ux * 1100
    body.vy = uy * 1100
    body.z = 0
    body.apexZ = TOP_Z - 1
    commitOrder([index, ...current.slice(0, -1)])
  }, [commitOrder])

  const cycle = useCallback(
    (direction: 1 | -1) => {
      if (direction === 1) {
        throwTop(1.3, -0.35, 1, 0)
      } else {
        bringBack()
      }
    },
    [throwTop, bringBack]
  )

  // 键盘焦点始终在当前顶部的卡片上
  useEffect(() => {
    if (!focusTop.current || openId) {
      return
    }
    focusTop.current = false
    const topCard = order[0]
    if (topCard !== undefined) {
      nodes.current[topCard]?.focus({ preventScroll: true })
    }
  }, [order, openId])

  const closeDetails = useCallback(() => {
    focusTop.current = true
    setOpenId(null)
  }, [])

  useEffect(() => {
    if (!openId) {
      return
    }
    closeRef.current?.focus({ preventScroll: true })
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        closeDetails()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [openId, closeDetails])

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    suppressClick.current = false
    if (drag.current || orderRef.current[0] !== index) {
      return
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return
    }
    const body = bodies.current[index]
    if (!body) {
      return
    }
    const node = event.currentTarget
    const rect = node.getBoundingClientRect()
    node.setPointerCapture(event.pointerId)
    drag.current = {
      pointerId: event.pointerId,
      index,
      startX: event.clientX,
      startY: event.clientY,
      baseX: body.x,
      baseY: body.y,
      width: node.offsetWidth,
      lever: event.clientY - rect.top < rect.height / 2 ? 1 : -1,
      moved: false,
      samples: [{ t: event.timeStamp, x: event.clientX, y: event.clientY }]
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) {
      return
    }
    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    if (!current.moved) {
      if (Math.hypot(dx, dy) < TAP_SLOP) {
        return
      }
      // 触屏锁轴：以纵向为主的滑动是页面滚动，放开卡片交给浏览器（touch-pan-y）
      if (event.pointerType !== "mouse" && Math.abs(dy) > Math.abs(dx)) {
        drag.current = null
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId)
        }
        return
      }
    }
    const body = bodies.current[current.index]
    if (!body) {
      return
    }
    current.moved = true
    current.samples.push({
      t: event.timeStamp,
      x: event.clientX,
      y: event.clientY
    })
    if (current.samples.length > 24) {
      current.samples.shift()
    }
    body.phase = "drag"
    body.x = current.baseX + dx
    body.y = current.baseY + dy
    body.s = 1
    // 以底边为轴：抓上半部时顶部甩出，抓下半部时反向
    body.r = Math.max(-1, Math.min(1, body.x / current.width)) * MAX_DRAG_ROTATION * current.lever
    body.vx = 0
    body.vy = 0
    body.vr = 0
    body.vs = 0
    progress.current = Math.min(Math.hypot(body.x, body.y) / (current.width * THROW_DISTANCE), 1)
    kick()
  }

  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) {
      return
    }
    drag.current = null
    progress.current = 0
    const body = bodies.current[current.index]
    if (!(body && current.moved)) {
      kick()
      return
    }
    if (cancelled) {
      // 手势被浏览器接管或丢失捕获：不甩出、不算点击，只弹回
      body.phase = "rest"
      kick()
      return
    }
    suppressClick.current = true
    const { vx, vy } = releaseVelocity(current.samples)
    const speed = Math.hypot(vx, vy)
    const distance = Math.hypot(body.x, body.y)
    // 朝牌堆方向的甩动是改变主意，不算甩出
    const heading = distance > 0 ? (vx * body.x + vy * body.y) / distance : 0
    const fast = speed > THROW_VELOCITY && heading > -0.2
    const far = distance > current.width * THROW_DISTANCE && heading > -0.3
    if (fast || far) {
      throwTop(vx, vy, body.x / (distance || 1), body.y / (distance || 1))
      return
    }
    // 弹回，并把松手速度带进弹簧
    body.phase = "rest"
    body.vx = vx * 1000
    body.vy = vy * 1000
    body.vr = ((vx * 1000) / current.width) * MAX_DRAG_ROTATION * current.lever
    kick()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    // 没有触发点击的拖动不能吞掉 Enter 或空格
    suppressClick.current = false
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault()
      focusTop.current = true
      cycle(1)
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault()
      focusTop.current = true
      cycle(-1)
    }
  }

  const topIndex = order[0] ?? 0
  const top = cards[topIndex]
  const open = openId ? cards.find((card) => card.id === openId) : undefined

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={cn(
          "relative mx-auto flex min-h-[32rem] w-full max-w-md flex-col items-center justify-center py-8",
          className
        )}
        style={{ "--deck-accent": accent } as CSSProperties}
      >
        <section
          aria-label="卡片堆：把卡片拖走或用方向键切换"
          className="relative aspect-[4/5] w-[min(16rem,calc(100%-5rem))]"
          // 详情是模态的：后面的内容不获得焦点
          inert={Boolean(open)}
        >
          {cards.map((card, index) => {
            const depth = order.indexOf(index)
            const isTop = depth === 0
            const isOpen = openId === card.id
            return (
              <button
                aria-label={`${card.title}，${card.subtitle}，打开详情`}
                className={cn(
                  "group/deck-card absolute inset-0 origin-bottom touch-pan-y select-none rounded-2xl text-left outline-none will-change-transform",
                  "shadow-[0_1px_2px_rgb(0_0_0/0.05),0_4px_12px_-4px_rgb(0_0_0/0.12)] transition-shadow duration-200 ease-out dark:shadow-[0_1px_2px_rgb(0_0_0/0.4),0_6px_16px_-6px_rgb(0_0_0/0.7)]",
                  "data-[state=drag]:shadow-[0_2px_4px_rgb(0_0_0/0.05),0_28px_48px_-16px_rgb(0_0_0/0.3)] data-[state=fly]:shadow-[0_2px_4px_rgb(0_0_0/0.05),0_28px_48px_-16px_rgb(0_0_0/0.3)]",
                  "focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-background",
                  isTop && "cursor-grab data-[state=drag]:cursor-grabbing",
                  isOpen && "shadow-none dark:shadow-none"
                )}
                data-state="rest"
                inert={!isTop}
                key={card.id}
                onClick={() => {
                  if (suppressClick.current) {
                    suppressClick.current = false
                    return
                  }
                  if (orderRef.current[0] === index) {
                    setOpenId(card.id)
                  }
                }}
                onKeyDown={handleKeyDown}
                onLostPointerCapture={(event) => handlePointerUp(event, true)}
                onPointerCancel={(event) => handlePointerUp(event, true)}
                onPointerDown={(event) => handlePointerDown(event, index)}
                onPointerMove={handlePointerMove}
                onPointerUp={(event) => handlePointerUp(event)}
                ref={(node) => {
                  nodes.current[index] = node
                }}
                style={{
                  transform: poseTransform(slotPose(index)),
                  zIndex: count - index
                }}
                tabIndex={isTop ? 0 : -1}
                type="button"
              >
                {!isOpen && (
                  <motion.span
                    className="flex h-full flex-col rounded-2xl border bg-card p-2"
                    layoutDependency={openId}
                    layoutId={`deck-${card.id}`}
                    transition={LAYOUT_SPRING}
                  >
                    <motion.span
                      className="relative block min-h-0 flex-1 overflow-hidden rounded-xl"
                      layoutDependency={openId}
                      layoutId={`deck-art-${card.id}`}
                      transition={LAYOUT_SPRING}
                    >
                      {card.art}
                    </motion.span>
                    <span className="flex items-end justify-between gap-3 px-1.5 pt-2.5 pb-1">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-foreground text-sm">
                          {card.title}
                        </span>
                        <span className="block truncate text-muted-foreground text-xs">
                          {card.subtitle}
                        </span>
                      </span>
                      {card.price && (
                        <span className="shrink-0 text-sm tabular-nums">{card.price}</span>
                      )}
                    </span>
                  </motion.span>
                )}
              </button>
            )
          })}
        </section>

        <div
          className="mt-8 flex w-[min(16rem,calc(100%-5rem))] items-center justify-between gap-2"
          inert={Boolean(open)}
        >
          <button
            aria-label="上一张"
            className={NAV_BUTTON}
            onClick={() => cycle(-1)}
            type="button"
          >
            <ChevronLeft className="size-4" />
          </button>
          <p
            aria-live="polite"
            className="min-w-0 truncate text-center text-muted-foreground text-xs tabular-nums"
          >
            <span className="text-foreground">{String(topIndex + 1).padStart(2, "0")}</span>
            {" / "}
            {String(count).padStart(2, "0")}
            <span className="sr-only">: {top?.title}</span>
          </p>
          <button aria-label="下一张" className={NAV_BUTTON} onClick={() => cycle(1)} type="button">
            <ChevronRight className="size-4" />
          </button>
        </div>

        <AnimatePresence>
          {open && (
            <DeckDetails
              actionLabel={actionLabel}
              card={open}
              closeRef={closeRef}
              key="details"
              onAction={onAction}
              onClose={closeDetails}
              openId={openId}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}

function DeckDetails({
  card,
  openId,
  actionLabel,
  onAction,
  onClose,
  closeRef
}: {
  card: DeckCard
  openId: string | null
  actionLabel: string
  onAction?: (card: DeckCard) => void
  onClose: () => void
  closeRef: RefObject<HTMLButtonElement | null>
}) {
  return (
    <motion.div
      animate={{ opacity: 1 }}
      className="absolute inset-0 z-[2000] flex items-center justify-center bg-background/85 p-3"
      exit={{ opacity: 0 }}
      initial={{ opacity: 0 }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
    >
      <motion.div
        aria-label={card.title}
        aria-modal="true"
        className="relative flex max-h-full w-full max-w-sm flex-col overflow-hidden rounded-2xl border bg-card p-2 shadow-[0_24px_48px_-12px_rgb(0_0_0/0.25)]"
        layoutDependency={openId}
        layoutId={`deck-${card.id}`}
        role="dialog"
        transition={LAYOUT_SPRING}
      >
        <motion.div
          className="relative aspect-[2/1] w-full shrink-0 overflow-hidden rounded-xl"
          layoutDependency={openId}
          layoutId={`deck-art-${card.id}`}
          transition={LAYOUT_SPRING}
        >
          {card.art}
        </motion.div>
        <motion.div
          animate={{ opacity: 1, y: 0 }}
          className="min-h-0 overflow-y-auto px-2 pt-3 pb-1"
          exit={{ opacity: 0, transition: { duration: 0.1 } }}
          initial={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.25, delay: 0.08, ease: EASE_OUT }}
        >
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="font-medium text-base">{card.title}</h3>
            {card.price && <span className="text-sm tabular-nums">{card.price}</span>}
          </div>
          <p className="text-muted-foreground text-xs">{card.subtitle}</p>
          <p className="mt-2 text-muted-foreground text-sm leading-relaxed">{card.description}</p>
          <dl className="mt-3 grid auto-cols-fr grid-flow-col gap-px overflow-hidden rounded-lg border bg-border">
            {card.specs.map((spec) => (
              <div className="min-w-0 bg-card px-2.5 py-2" key={spec.label}>
                <dt className="text-[11px] text-muted-foreground">{spec.label}</dt>
                <dd className="truncate text-xs">{spec.value}</dd>
              </div>
            ))}
          </dl>
          <button
            className="mt-3 h-9 w-full rounded-lg bg-[var(--deck-accent)] font-medium text-primary-foreground text-sm transition-[filter] duration-150 ease-out hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:brightness-95"
            onClick={() => onAction?.(card)}
            type="button"
          >
            {actionLabel}
          </button>
        </motion.div>
        <button
          aria-label="关闭详情"
          className="absolute top-4 right-4 flex size-7 items-center justify-center rounded-full bg-card text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={onClose}
          ref={closeRef}
          type="button"
        >
          <X className="size-3.5" />
        </button>
      </motion.div>
    </motion.div>
  )
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const
const LAYOUT_SPRING = { type: "spring", duration: 0.45, bounce: 0 } as const
const NAV_BUTTON =
  "flex size-8 shrink-0 items-center justify-center rounded-full border text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:translate-y-px"
