/**
 * 拉绳开关 sense.pull-cord（移植自 Kokonut UI Pull Cord，MIT，作者 @dorianbaffier）：
 * 吊灯下垂着一根拉绳，拉过一定长度「咔」地切换一次（拉的过程中就切换，不等松手），松手后绳子晃回原位。
 * - 绳子是一串定长链节，Verlet 积分 + 约束迭代，固定步长 1/120 秒，任何刷新率下都稳定；静止后停止计算；
 * - 拉长有阻尼，越拉越紧，拉不脱挂点；
 * - 键盘：隐藏的 switch 按钮，回车或空格切换并让绳子轻轻一抖；系统要求减少动效时松手直接复位；
 * - bare 为悬挂样式：没有卡片底与文字，只有灯与绳，只有绳子与绳坠能点，其余区域不挡住下面的内容。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react"
import { cn } from "../core/cn"
import type { PullCordProps } from "./pull-cord.schema"

const WIDTH = 288
const HEIGHT = 360
/** 绳子的挂点：灯罩下方 */
const ANCHOR = { x: WIDTH / 2 + 36, y: 116 }
const LINKS = 12
const LINK = 8.5
const STEP = 1 / 120
const GRAVITY = 1400
const DAMPING = 0.992
/** 链节一步内的最大位移：松开拉长的绳子时不会甩进灯罩 */
const MAX_SPEED = 4
/** 隔一节的两点不近于此，绳子弯成弧而不是折角 */
const BEND_MIN = LINK * 1.9
const BEND_STIFFNESS = 0.8
const ITERATIONS = 14
/** 超出绳长多少触发切换，最多能拉长多少 */
const CLICK_PULL = 22
const MAX_STRETCH = 34
const REST_EPSILON = 0.015
const REST_STEPS = 24

function damp(distance: number, max: number) {
  return max * (1 - Math.exp(-distance / max))
}

function haptic() {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(8)
}

interface Chain {
  xs: Float64Array
  ys: Float64Array
  held: number
}

/** 把 a、b 两点拉向相距 length；弯曲约束只推开、每次只推一部分：有刚度但不僵硬 */
function relax(chain: Chain, a: number, b: number, length: number, bend: boolean) {
  const { xs, ys, held } = chain
  const aFixed = a === 0 || a === held
  const bFixed = b === held
  if (aFixed && bFixed) return
  const dx = (xs[b] ?? 0) - (xs[a] ?? 0)
  const dy = (ys[b] ?? 0) - (ys[a] ?? 0)
  const dist = Math.hypot(dx, dy) || 0.0001
  if (bend && dist >= length) return
  const diff = ((dist - length) / dist) * (bend ? BEND_STIFFNESS : 1)
  const wa = aFixed ? 0 : bFixed ? 1 : 0.5
  xs[a] = (xs[a] ?? 0) + dx * diff * wa
  ys[a] = (ys[a] ?? 0) + dy * diff * wa
  xs[b] = (xs[b] ?? 0) - dx * diff * (1 - wa)
  ys[b] = (ys[b] ?? 0) - dy * diff * (1 - wa)
}

/** 过链节各点的平滑曲线 */
function cordPath(xs: Float64Array, ys: Float64Array) {
  const at = (arr: Float64Array, i: number) => (arr[i] ?? 0).toFixed(2)
  let d = `M${at(xs, 0)} ${at(ys, 0)}`
  for (let i = 1; i < xs.length - 1; i++) {
    const mx = (((xs[i] ?? 0) + (xs[i + 1] ?? 0)) / 2).toFixed(2)
    const my = (((ys[i] ?? 0) + (ys[i + 1] ?? 0)) / 2).toFixed(2)
    d += ` Q${at(xs, i)} ${at(ys, i)} ${mx} ${my}`
  }
  const n = xs.length - 1
  return `${d} L${at(xs, n)} ${at(ys, n)}`
}

function restingChain() {
  const xs = new Float64Array(LINKS + 1)
  const ys = new Float64Array(LINKS + 1)
  for (let i = 0; i <= LINKS; i++) {
    xs[i] = ANCHOR.x
    ys[i] = ANCHOR.y + i * LINK
  }
  return { xs, ys }
}

const REST = restingChain()
const REST_PATH = cordPath(REST.xs, REST.ys)

export function PullCord({
  checked: checkedProp,
  defaultChecked = true,
  onCheckedChange,
  label = "开关",
  bare = false,
  className
}: PullCordProps & { onCheckedChange?: (checked: boolean) => void; className?: string }) {
  const [internal, setInternal] = useState(defaultChecked)
  const checked = checkedProp ?? internal
  const [focused, setFocused] = useState(false)
  const [grabbing, setGrabbing] = useState(false)

  const svgRef = useRef<SVGSVGElement>(null)
  const cordRef = useRef<SVGPathElement>(null)
  const hitRef = useRef<SVGPathElement>(null)
  const beadRef = useRef<SVGGElement>(null)

  const sim = useRef({
    xs: Float64Array.from(REST.xs),
    ys: Float64Array.from(REST.ys),
    pxs: Float64Array.from(REST.xs),
    pys: Float64Array.from(REST.ys),
    raf: 0,
    last: 0,
    carry: 0,
    still: 0,
    /** 被抓住的链节与手的位置 */
    held: -1,
    targetX: 0,
    targetY: 0,
    armed: true,
    reduceMotion: false
  })

  // 指针回调比产生它的那次渲染活得久，从这里读最新值
  const latest = useRef({ checked, toggle: (_next: boolean) => {} })
  const toggle = useCallback(
    (next: boolean) => {
      if (checkedProp === undefined) setInternal(next)
      onCheckedChange?.(next)
    },
    [checkedProp, onCheckedChange]
  )
  latest.current = { checked, toggle }

  const draw = useCallback(() => {
    const { xs, ys } = sim.current
    const d = cordPath(xs, ys)
    cordRef.current?.setAttribute("d", d)
    hitRef.current?.setAttribute("d", d)
    const n = LINKS
    const bx = xs[n] ?? 0
    const by = ys[n] ?? 0
    const angle = (Math.atan2(bx - (xs[n - 1] ?? 0), by - (ys[n - 1] ?? 0)) * 180) / Math.PI
    beadRef.current?.setAttribute(
      "transform",
      `translate(${bx.toFixed(2)} ${by.toFixed(2)}) rotate(${(-angle).toFixed(2)})`
    )
  }, [])

  // Verlet：自由链节保持上一步的速度并受重力；被抓住的链节跟手
  const integrate = useCallback(() => {
    const s = sim.current
    const { xs, ys, pxs, pys } = s
    let moved = 0
    for (let i = 1; i <= LINKS; i++) {
      if (i === s.held) continue
      let vx = ((xs[i] ?? 0) - (pxs[i] ?? 0)) * DAMPING
      let vy = ((ys[i] ?? 0) - (pys[i] ?? 0)) * DAMPING
      const speed = Math.hypot(vx, vy)
      if (speed > MAX_SPEED) {
        vx *= MAX_SPEED / speed
        vy *= MAX_SPEED / speed
      }
      pxs[i] = xs[i] ?? 0
      pys[i] = ys[i] ?? 0
      xs[i] = (xs[i] ?? 0) + vx
      ys[i] = (ys[i] ?? 0) + vy + GRAVITY * STEP * STEP
      moved = Math.max(moved, Math.abs(vx) + Math.abs(vy))
    }
    if (s.held > 0) {
      const i = s.held
      moved = Math.max(
        moved,
        Math.abs(s.targetX - (xs[i] ?? 0)) + Math.abs(s.targetY - (ys[i] ?? 0))
      )
      pxs[i] = xs[i] ?? 0
      pys[i] = ys[i] ?? 0
      xs[i] = s.targetX
      ys[i] = s.targetY
    }
    return moved
  }, [])

  // 每节拉回定长，隔一节的点不折得太近；挂点与被抓的链节不动
  const constrain = useCallback(() => {
    const s = sim.current
    for (let k = 0; k < ITERATIONS; k++) {
      for (let i = 0; i < LINKS; i++) relax(s, i, i + 1, LINK, false)
      for (let i = 0; i + 2 <= LINKS; i++) relax(s, i, i + 2, BEND_MIN, true)
    }
  }, [])

  const tick = useCallback(
    (now: number) => {
      const s = sim.current
      s.raf = 0
      const elapsed = s.last ? Math.min((now - s.last) / 1000, 0.05) : STEP
      s.last = now
      s.carry += elapsed
      let moved = 0
      while (s.carry >= STEP) {
        moved = Math.max(moved, integrate())
        constrain()
        s.carry -= STEP
      }
      draw()
      s.still = moved < REST_EPSILON ? s.still + 1 : 0
      if (s.held > 0 || s.still < REST_STEPS) s.raf = requestAnimationFrame(tick)
      else s.last = 0
    },
    [draw, integrate, constrain]
  )

  const wake = useCallback(() => {
    const s = sim.current
    s.still = 0
    if (!s.raf) s.raf = requestAnimationFrame(tick)
  }, [tick])

  useEffect(() => {
    const s = sim.current
    s.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    return () => cancelAnimationFrame(s.raf)
  }, [])

  // 图在自己的坐标里画，把指针换算进去
  const localPoint = (event: PointerEvent) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return {
      x: ((event.clientX - rect.left) / rect.width) * WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * HEIGHT
    }
  }

  // 手可以把绳子拉得比绳长多一点，阻力越来越大，但拉不脱挂点
  const reach = (index: number, x: number, y: number) => {
    const dx = x - ANCHOR.x
    const dy = y - ANCHOR.y
    const dist = Math.hypot(dx, dy) || 0.0001
    const length = index * LINK
    if (dist <= length) return { x, y, pull: 0 }
    const allowed = length + damp(dist - length, MAX_STRETCH)
    return {
      x: ANCHOR.x + (dx / dist) * allowed,
      y: ANCHOR.y + (dy / dist) * allowed,
      pull: dy > 0 ? (allowed - length) * (dy / dist) : 0
    }
  }

  const handlePointerDown = (event: PointerEvent<SVGElement>) => {
    const s = sim.current
    if (s.held > 0) return
    if (event.pointerType === "mouse" && event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const point = localPoint(event)
    // 抓住离按下处最近的链节
    let nearest = LINKS
    let best = Number.POSITIVE_INFINITY
    for (let i = 1; i <= LINKS; i++) {
      const d = Math.hypot((s.xs[i] ?? 0) - point.x, (s.ys[i] ?? 0) - point.y)
      if (d < best) {
        best = d
        nearest = i
      }
    }
    // 捕获在被按下的绳子或绳坠上：悬挂样式下 svg 本身不接收指针
    event.currentTarget.setPointerCapture(event.pointerId)
    s.held = nearest
    s.targetX = s.xs[nearest] ?? 0
    s.targetY = s.ys[nearest] ?? 0
    s.armed = true
    setGrabbing(true)
    wake()
  }

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const s = sim.current
    if (s.held < 0) return
    const point = localPoint(event)
    const target = reach(s.held, point.x, point.y)
    s.targetX = target.x
    s.targetY = target.y
    // 每拉一次只切换一次，拉够就切换；绳子回缩后重新待命
    if (s.armed && target.pull > CLICK_PULL) {
      s.armed = false
      haptic()
      latest.current.toggle(!latest.current.checked)
    } else if (!s.armed && target.pull < CLICK_PULL * 0.4) {
      s.armed = true
    }
    wake()
  }

  const handlePointerUp = () => {
    const s = sim.current
    if (s.held < 0) return
    s.held = -1
    setGrabbing(false)
    if (s.reduceMotion) {
      // 不晃：直接落回原位
      s.xs.set(REST.xs)
      s.ys.set(REST.ys)
      s.pxs.set(REST.xs)
      s.pys.set(REST.ys)
      draw()
      return
    }
    wake()
  }

  const handleKeyToggle = () => {
    toggle(!checked)
    const s = sim.current
    if (!s.reduceMotion) {
      // 绳坠轻轻一抖，按键也有回应
      s.pys[LINKS] = (s.ys[LINKS] ?? 0) - 5
      wake()
    }
  }

  return (
    <div
      className={cn(
        "relative select-none overflow-hidden",
        bare
          ? "pointer-events-none"
          : cn(
              "rounded-3xl border transition-colors duration-300 ease-out",
              checked
                ? "border-zinc-200 bg-white text-zinc-900"
                : "border-zinc-800 bg-zinc-950 text-zinc-100"
            ),
        className
      )}
      style={{ width: WIDTH, height: HEIGHT }}
    >
      <svg
        ref={svgRef}
        aria-hidden="true"
        width={WIDTH}
        height={HEIGHT}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className={cn(
          "absolute inset-0 touch-none",
          grabbing ? "cursor-grabbing" : "cursor-default"
        )}
        style={bare ? { pointerEvents: "none" } : undefined}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={handlePointerUp}
      >
        {/* 吊线与灯罩 */}
        <line
          x1={WIDTH / 2}
          x2={WIDTH / 2}
          y1={0}
          y2={62}
          strokeWidth={1.5}
          className={cn(
            "transition-[stroke] duration-300 ease-out",
            checked ? "stroke-zinc-300" : "stroke-zinc-700"
          )}
        />
        <path
          d={`M${WIDTH / 2 - 14} 62 h28 l38 50 q2 4 -3 4 h-98 q-5 0 -3 -4 Z`}
          className={cn(
            "transition-[fill] duration-300 ease-out",
            checked ? "fill-zinc-900" : "fill-zinc-800"
          )}
        />
        {/* 灯泡：亮或不亮 */}
        <path
          d={`M${WIDTH / 2 - 15} 116 a15 13 0 0 0 30 0 Z`}
          className={cn(
            "transition-[fill] duration-300 ease-out",
            checked ? "fill-amber-300" : "fill-zinc-700"
          )}
        />
        <path
          ref={cordRef}
          d={REST_PATH}
          fill="none"
          strokeLinecap="round"
          strokeWidth={1.5}
          className={cn(
            "transition-[stroke] duration-300 ease-out",
            checked ? "stroke-zinc-400" : "stroke-zinc-600"
          )}
        />
        {/* 加宽的透明绳子，好抓 */}
        <path
          ref={hitRef}
          d={REST_PATH}
          fill="none"
          stroke="transparent"
          strokeWidth={22}
          pointerEvents="stroke"
          onPointerDown={handlePointerDown}
          className={cn(!grabbing && "cursor-grab")}
        />
        <g
          ref={beadRef}
          transform={`translate(${ANCHOR.x} ${ANCHOR.y + LINKS * LINK})`}
          onPointerDown={handlePointerDown}
          className={cn(!grabbing && "cursor-grab")}
        >
          <circle r={20} fill="transparent" pointerEvents="all" />
          {focused && (
            <rect
              x={-10}
              y={-4}
              width={20}
              height={30}
              rx={9}
              strokeWidth={2}
              className="fill-none stroke-zinc-400"
            />
          )}
          <rect
            x={-5}
            y={1}
            width={10}
            height={20}
            rx={5}
            className={cn(
              "transition-[fill] duration-300 ease-out",
              checked ? "fill-zinc-800" : "fill-zinc-300"
            )}
          />
        </g>
      </svg>

      {!bare && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-6">
          <p className="font-medium text-sm">{label}</p>
          <p className="text-sm text-zinc-500">{checked ? "开" : "关"} · 拉一下绳子</p>
        </div>
      )}

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className="sr-only pointer-events-auto"
        onClick={handleKeyToggle}
        onFocus={(event) => setFocused(event.currentTarget.matches(":focus-visible"))}
        onBlur={() => setFocused(false)}
      />
    </div>
  )
}
