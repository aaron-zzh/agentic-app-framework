/**
 * 卡片轨道 sense.carousel-cards（移植自 Kokonut UI Carousel Cards「Momentum Rail」，MIT，作者 @dorianbaffier）：
 * 一排可用鼠标甩动的卡片。松手时按速度推算落点，弹簧吸附到最近的卡片，两端有橡皮筋回弹；
 * 滚动位置驱动卡片的纵深倾斜与正中卡片的副标题（CSS 滚动驱动动画，不支持的浏览器显示平面卡片）。
 * - 选中：传入 active 时高亮该卡片并转到正中，点卡片回调 onSelect；左右键逐张，Home / End 到两端；
 * - 封面：图片地址，或宿主传入画好的封面节点（cover），如分页播放器的页缩略图；
 * - 头部：默认为标题、计数与前后箭头；宿主可传 header 取代（如多页预览的翻页与显示方式）。
 * 与原版的区别：去掉内置插画、收藏与价格，加选中与自定义封面，文案改中文，配色用主题色。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState
} from "react"
import { cn } from "../core/cn"

export interface CarouselCard {
  id: string
  title: string
  /** 卡片转到正中时显示 */
  subtitle?: string
  badge?: string
  /** 封面图片地址 */
  image?: string
  /** 宿主画好的封面，优先于 image */
  cover?: ReactNode
  /** 所属分组（如文档标题）：相邻同组的卡片连成一组，组首卡片上方显示分组名并与前一组留出间隔 */
  group?: string
}

export interface CarouselCardsProps {
  items: CarouselCard[]
  /** 选中的卡片：高亮并转到正中 */
  active?: number
  onSelect?: (index: number) => void
  title?: string
  /** 宿主自定义的头部，传入时取代默认头部（标题、计数与前后箭头） */
  header?: ReactNode
  /** 卡片宽（像素） */
  cardWidth?: number
  /** 封面宽高比 */
  aspect?: number
  className?: string
}

/*
 * 纵深在主线程之外算：每张卡片是横向的视图时间线（0% 从右边进入，50% 在正中，100% 从左边离开）。
 * 不支持滚动驱动动画的浏览器得到平面卡片，副标题全部显示；要求减少动效时只保留副标题淡入。
 */
const RAIL_CSS = `
@keyframes sense-rail-tilt {
  0% { transform: perspective(900px) translateZ(-120px) rotateY(-14deg); }
  50% { transform: perspective(900px) translateZ(0) rotateY(0deg); }
  100% { transform: perspective(900px) translateZ(-120px) rotateY(14deg); }
}
@keyframes sense-rail-details {
  0%, 32% { opacity: 0; transform: translate3d(0, 4px, 0); }
  45%, 55% { opacity: 1; transform: translate3d(0, 0, 0); }
  68%, 100% { opacity: 0; transform: translate3d(0, 4px, 0); }
}
@supports (animation-timeline: view()) {
  .sense-rail-card { view-timeline: --sense-rail inline; }
  .sense-rail-details {
    animation: sense-rail-details linear both;
    animation-timeline: --sense-rail;
  }
  @media (prefers-reduced-motion: no-preference) {
    .sense-rail-tilt {
      animation: sense-rail-tilt linear both;
      animation-timeline: --sense-rail;
    }
  }
}
`

const STRETCHED = "outline-none after:absolute after:inset-0 after:rounded-xl after:content-['']"

function RailCard({
  item,
  index,
  selected,
  aspect,
  groupStart,
  grouped,
  onSelect
}: {
  item: CarouselCard
  index: number
  selected: boolean
  aspect: number
  /** 本卡片是否为一组的第一张（显示分组名、与前一组留出间隔） */
  groupStart: boolean
  /** 轨道中是否有分组：有时每张卡片上方留出分组名一行，保持封面对齐 */
  grouped: boolean
  onSelect?: (index: number) => void
}) {
  return (
    <li
      className={cn(
        "sense-rail-card w-(--rail-card) flex-none snap-center",
        groupStart && index > 0 && "ml-6"
      )}
    >
      <div className="sense-rail-tilt group/rail-card relative">
        {grouped && (
          <p className="h-4 truncate px-0.5 text-[11px] text-muted-foreground">
            {groupStart ? item.group : ""}
          </p>
        )}
        <div
          className={cn(
            "relative overflow-hidden rounded-xl bg-muted ring-offset-2 ring-offset-background group-has-[[data-rail-link]:focus-visible]/rail-card:ring-2 group-has-[[data-rail-link]:focus-visible]/rail-card:ring-ring",
            selected && "ring-2 ring-primary"
          )}
          style={{ aspectRatio: aspect }}
        >
          {item.cover ??
            (item.image && (
              // biome-ignore lint/performance/noImgElement: 普通 img，组件不依赖 next/image 配置
              <img
                alt=""
                className="h-full w-full object-cover"
                decoding="async"
                draggable={false}
                loading="lazy"
                src={item.image}
              />
            ))}
          {item.badge && (
            <span className="absolute top-2 left-2 rounded-md bg-background/90 px-1.5 py-0.5 font-medium text-[11px] text-foreground tabular-nums shadow-sm">
              {item.badge}
            </span>
          )}
        </div>
        <div className="px-0.5 pt-2">
          <h3 className="truncate font-medium text-foreground text-xs">
            {/* 按钮铺满整张卡片 */}
            <button
              type="button"
              data-rail-link=""
              aria-current={selected || undefined}
              className={cn(STRETCHED, "cursor-pointer text-left")}
              onClick={() => onSelect?.(index)}
            >
              {item.title}
            </button>
          </h3>
          {item.subtitle && (
            <p className="sense-rail-details truncate text-[11px] text-muted-foreground tabular-nums">
              {item.subtitle}
            </p>
          )}
        </div>
      </div>
    </li>
  )
}

/* 惯性：拖动、推算落点、弹簧吸附到卡片、两端橡皮筋 */

const STIFFNESS = 170
const DAMPING = 26 // 约 2·√170：临界阻尼，吸附到卡片时不回弹
const DECELERATION = 0.997 // UIScrollView 的常规减速率，每毫秒
const DRAG_THRESHOLD = 4

const rubber = (overshoot: number, size: number) =>
  Math.sign(overshoot) * (1 - 1 / ((Math.abs(overshoot) * 0.55) / size + 1)) * size

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

interface RailState {
  mode: "idle" | "pressing" | "dragging" | "spring"
  pointerId: number
  startX: number
  startPos: number
  pos: number
  vel: number
  target: number
  samples: { t: number; x: number }[]
  raf: number
  last: number
  suppressClick: boolean
  /** 按下时轨道还在动，松手要让它吸附 */
  caught: boolean
}

const maxScroll = (scroller: HTMLElement) => scroller.scrollWidth - scroller.clientWidth

const snapPoints = (scroller: HTMLElement, track: HTMLUListElement) => {
  const max = maxScroll(scroller)
  return Array.from(track.children, (child) => {
    const card = child as HTMLElement
    const center = track.offsetLeft + card.offsetLeft + card.offsetWidth / 2
    return clamp(center - scroller.clientWidth / 2, 0, max)
  })
}

const nearestIndex = (points: number[], pos: number) => {
  let best = 0
  for (let i = 1; i < points.length; i++) {
    if (Math.abs((points[i] ?? 0) - pos) < Math.abs((points[best] ?? 0) - pos)) best = i
  }
  return best
}

// 松手速度（px/ms）取最后 100 ms 的采样；松手前停顿过就不算甩动
const releaseVelocity = (samples: RailState["samples"], now: number) => {
  const first = samples[0]
  const last = samples.at(-1) ?? first
  if (!first || !last) return 0
  const dt = last.t - first.t
  if (dt <= 0 || now - last.t > 60) return 0
  return -(last.x - first.x) / dt
}

function useMomentumRail(
  scrollerRef: RefObject<HTMLElement | null>,
  trackRef: RefObject<HTMLUListElement | null>,
  onIndex: (index: number) => void
) {
  const state = useRef<RailState>({
    mode: "idle",
    pointerId: -1,
    startX: 0,
    startPos: 0,
    pos: 0,
    vel: 0,
    target: 0,
    samples: [],
    raf: 0,
    last: 0,
    suppressClick: false,
    caught: false
  })
  const onIndexRef = useRef(onIndex)
  onIndexRef.current = onIndex

  // 写入虚拟位置：范围内的部分原生滚动，超出的部分变成轨道上的阻尼位移（橡皮筋）
  const apply = useCallback(
    (pos: number) => {
      const scroller = scrollerRef.current
      const track = trackRef.current
      if (!scroller || !track) return
      const inRange = clamp(pos, 0, maxScroll(scroller))
      scroller.scrollLeft = inRange
      const over = pos - inRange
      track.style.transform =
        Math.abs(over) > 0.1
          ? `translate3d(${(-rubber(over, scroller.clientWidth)).toFixed(2)}px,0,0)`
          : ""
    },
    [scrollerRef, trackRef]
  )

  // 脚本接管位置时关掉原生滚动吸附
  const setFree = useCallback(
    (free: boolean) => {
      const scroller = scrollerRef.current
      if (scroller) scroller.dataset.free = String(free)
    },
    [scrollerRef]
  )

  const step = useCallback(
    (now: number) => {
      const s = state.current
      const dt = Math.min((now - s.last) / 1000, 1 / 30)
      s.last = now
      // 半隐式欧拉分四步，任何帧率下弹簧都稳定
      const h = dt / 4
      for (let i = 0; i < 4; i++) {
        const accel = -STIFFNESS * (s.pos - s.target) - DAMPING * s.vel
        s.vel += accel * h
        s.pos += s.vel * h
      }
      if (Math.abs(s.pos - s.target) < 0.5 && Math.abs(s.vel) < 8) {
        s.pos = s.target
        s.vel = 0
        s.mode = "idle"
        apply(s.target)
        setFree(false)
        return
      }
      apply(s.pos)
      s.raf = requestAnimationFrame(step)
    },
    [apply, setFree]
  )

  const springTo = useCallback(
    (target: number, velocity: number, instant = false) => {
      const s = state.current
      const scroller = scrollerRef.current
      if (!scroller) return
      cancelAnimationFrame(s.raf)
      // 弹簧、拖动或接住的轨道带着自己的虚拟位置（含越界部分）
      if (s.mode === "idle") s.pos = scroller.scrollLeft
      s.target = target
      s.vel = velocity
      if (instant || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        s.mode = "idle"
        s.pos = target
        apply(target)
        setFree(false)
        return
      }
      s.mode = "spring"
      setFree(true)
      s.last = performance.now()
      s.raf = requestAnimationFrame(step)
    },
    [apply, scrollerRef, setFree, step]
  )

  const goTo = useCallback(
    (index: number, instant = false) => {
      const scroller = scrollerRef.current
      const track = trackRef.current
      if (!scroller || !track) return
      const s = state.current
      const points = snapPoints(scroller, track)
      const target = points[clamp(index, 0, points.length - 1)]
      if (target === undefined) return
      springTo(target, s.mode === "spring" ? s.vel : 0, instant)
    },
    [scrollerRef, springTo, trackRef]
  )

  const currentIndex = useCallback(() => {
    const scroller = scrollerRef.current
    const track = trackRef.current
    if (!scroller || !track) return 0
    const s = state.current
    const pos = s.mode === "spring" ? s.target : scroller.scrollLeft
    return nearestIndex(snapPoints(scroller, track), pos)
  }, [scrollerRef, trackRef])

  useEffect(() => {
    const scroller = scrollerRef.current
    const track = trackRef.current
    if (!scroller || !track) return
    const s = state.current
    let scrollRaf = 0

    const onScroll = () => {
      cancelAnimationFrame(scrollRaf)
      scrollRaf = requestAnimationFrame(() => {
        onIndexRef.current(nearestIndex(snapPoints(scroller, track), scroller.scrollLeft))
      })
    }

    const suppressNextClick = () => {
      s.suppressClick = true
      setTimeout(() => {
        s.suppressClick = false
      }, 0)
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return
      if ((e.target as Element).closest("button:not([data-rail-link])")) return
      cancelAnimationFrame(s.raf)
      // 接住还在动的轨道时保留它的虚拟位置（含越界部分）
      s.caught = s.mode === "spring"
      s.pos = s.caught ? s.pos : scroller.scrollLeft
      s.mode = "pressing"
      s.pointerId = e.pointerId
      s.startX = e.clientX
      s.startPos = s.pos
      s.samples = [{ t: e.timeStamp, x: e.clientX }]
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== s.pointerId) return
      const dx = e.clientX - s.startX
      if (s.mode === "pressing" && Math.abs(dx) > DRAG_THRESHOLD) {
        s.mode = "dragging"
        scroller.setPointerCapture(e.pointerId)
        scroller.dataset.dragging = "true"
        setFree(true)
      }
      if (s.mode !== "dragging") return
      s.pos = s.startPos - dx
      apply(s.pos)
      s.samples.push({ t: e.timeStamp, x: e.clientX })
      while (s.samples.length > 2 && e.timeStamp - (s.samples[0]?.t ?? 0) > 100) s.samples.shift()
    }

    const onRelease = (e: PointerEvent) => {
      if (e.pointerId !== s.pointerId) return
      s.pointerId = -1
      if (s.mode !== "dragging") {
        if (s.caught) {
          // 飞行中被接住后松手：吸附到最近的卡片；像原生列表一样，接住的那一下不打开卡片
          suppressNextClick()
          const points = snapPoints(scroller, track)
          springTo(points[nearestIndex(points, s.pos)] ?? 0, 0)
          return
        }
        // 没拖起来的按压交还原生吸附
        s.mode = "idle"
        setFree(false)
        return
      }
      scroller.dataset.dragging = "false"
      suppressNextClick()
      const v = releaseVelocity(s.samples, e.timeStamp)
      const projected = s.pos + (v * DECELERATION) / (1 - DECELERATION)
      const points = snapPoints(scroller, track)
      springTo(points[nearestIndex(points, projected)] ?? 0, v * 1000)
    }

    // 拖动结束在卡片上时不触发卡片点击
    const onClickCapture = (e: MouseEvent) => {
      if (!s.suppressClick) return
      e.preventDefault()
      e.stopPropagation()
      s.suppressClick = false
    }

    // 滚轮或触摸接管正在运行的弹簧
    const onNativeInput = () => {
      if (s.mode !== "spring") return
      cancelAnimationFrame(s.raf)
      s.mode = "idle"
      apply(clamp(s.pos, 0, maxScroll(scroller)))
      setFree(false)
    }

    scroller.addEventListener("scroll", onScroll, { passive: true })
    scroller.addEventListener("pointerdown", onPointerDown)
    scroller.addEventListener("pointermove", onPointerMove)
    scroller.addEventListener("pointerup", onRelease)
    scroller.addEventListener("pointercancel", onRelease)
    scroller.addEventListener("lostpointercapture", onRelease)
    scroller.addEventListener("click", onClickCapture, true)
    scroller.addEventListener("wheel", onNativeInput, { passive: true })
    scroller.addEventListener("touchstart", onNativeInput, { passive: true })
    return () => {
      cancelAnimationFrame(scrollRaf)
      cancelAnimationFrame(s.raf)
      scroller.removeEventListener("scroll", onScroll)
      scroller.removeEventListener("pointerdown", onPointerDown)
      scroller.removeEventListener("pointermove", onPointerMove)
      scroller.removeEventListener("pointerup", onRelease)
      scroller.removeEventListener("pointercancel", onRelease)
      scroller.removeEventListener("lostpointercapture", onRelease)
      scroller.removeEventListener("click", onClickCapture, true)
      scroller.removeEventListener("wheel", onNativeInput)
      scroller.removeEventListener("touchstart", onNativeInput)
    }
  }, [apply, scrollerRef, setFree, springTo, trackRef])

  return { goTo, currentIndex }
}

// 两端用 aria-disabled 而不是 disabled，焦点留在原处
const ARROW_CLASS =
  "grid size-7 cursor-pointer place-items-center rounded-full border bg-background text-foreground transition-[background-color,opacity] duration-150 ease-out hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-background"

export function CarouselCards({
  items,
  active,
  onSelect,
  title,
  header,
  cardWidth = 176,
  aspect = 16 / 9,
  className
}: CarouselCardsProps) {
  const scrollerRef = useRef<HTMLElement>(null)
  const trackRef = useRef<HTMLUListElement>(null)
  const grouped = items.some((item) => item.group !== undefined)
  const [centered, setCentered] = useState(active ?? 0)
  const { goTo, currentIndex } = useMomentumRail(scrollerRef, trackRef, setCentered)

  // 选中项变化时转到正中；首次直接定位，不做动画
  const placed = useRef(false)
  useEffect(() => {
    if (active === undefined) return
    goTo(active, !placed.current)
    placed.current = true
  }, [active, goTo])

  const step = (delta: number) => goTo(currentIndex() + delta)
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== scrollerRef.current) return
    const next =
      e.key === "ArrowLeft"
        ? currentIndex() - 1
        : e.key === "ArrowRight"
          ? currentIndex() + 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? items.length - 1
              : null
    if (next === null) return
    // 不再冒泡到外层（如分页舞台的翻页键）
    e.preventDefault()
    e.stopPropagation()
    goTo(next)
  }

  return (
    <section
      aria-label={title ?? "卡片"}
      aria-roledescription="carousel"
      className={cn("@container/rail w-full py-2", className)}
      style={{ "--rail-card": `${cardWidth}px` } as CSSProperties}
    >
      {header ?? (
        <div className="flex items-center justify-between gap-4 px-3">
          <h2 className="truncate font-medium text-foreground text-sm">{title}</h2>
          <div className="flex shrink-0 items-center gap-2">
            <span aria-live="polite" className="mr-1 text-muted-foreground text-xs tabular-nums">
              {String(centered + 1).padStart(2, "0")}
              <span aria-hidden="true"> / </span>
              <span className="sr-only">共</span>
              {String(items.length).padStart(2, "0")}
            </span>
            <button
              type="button"
              aria-disabled={centered === 0}
              aria-label="向前"
              className={ARROW_CLASS}
              onClick={() => step(-1)}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </button>
            <button
              type="button"
              aria-disabled={centered === items.length - 1}
              aria-label="向后"
              className={ARROW_CLASS}
              onClick={() => step(1)}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          </div>
        </div>
      )}

      <section
        ref={scrollerRef}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: 可聚焦的轨道让键盘用户用方向键
        tabIndex={0}
        aria-label={`${title ?? "卡片"}，用方向键移动`}
        onKeyDown={onKeyDown}
        className="relative snap-x snap-mandatory overflow-x-auto overscroll-x-contain py-3 outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[dragging=true]:cursor-grabbing data-[free=true]:snap-none [&::-webkit-scrollbar]:hidden [@media(pointer:fine)]:cursor-grab [@media(pointer:fine)]:select-none"
      >
        <ul
          ref={trackRef}
          className="relative flex w-max gap-3 px-[calc(50cqw-var(--rail-card)/2)]"
        >
          {items.map((item, index) => (
            <RailCard
              key={item.id}
              item={item}
              index={index}
              selected={index === active}
              aspect={aspect}
              groupStart={item.group !== undefined && item.group !== items[index - 1]?.group}
              grouped={grouped}
              onSelect={onSelect}
            />
          ))}
        </ul>
      </section>

      <style href="sense-carousel-cards" precedence="default">
        {RAIL_CSS}
      </style>
    </section>
  )
}
