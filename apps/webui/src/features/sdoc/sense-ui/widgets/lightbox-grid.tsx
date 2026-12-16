/**
 * 灯箱图集 sense.lightbox-grid（移植自 Kokonut UI Lightbox Grid，MIT，作者 @dorianbaffier）：
 * 图片网格，点缩略图放大成全屏查看；打开的图片自始至终是同一个元素，用变换与裁切从格子飞到屏幕中央再飞回。
 * - 查看时：左右键、按钮或横向拖动切换，Esc、点背景或向下拖走关闭；焦点留在查看器内；
 * - 查看器挂到 document.body（屏幕坐标），不受分页舞台缩放影响；键盘事件不再冒泡到舞台，避免同时翻页；
 * - 图片尺寸用于在加载前算好打开后的位置；系统要求减少动效时只淡入淡出。
 * 与原版的区别：用 <img> 代替 next/image，文案改中文，动效库用 framer-motion。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import {
  animate,
  type MotionValue,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform
} from "framer-motion"
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState
} from "react"
import { createPortal } from "react-dom"
import { cn } from "../core/cn"

export interface LightboxImage {
  src: string
  alt: string
  /** 原始尺寸：不等加载即可算出打开后的位置 */
  width: number
  height: number
  caption?: string
}

export interface LightboxGridProps {
  images: LightboxImage[]
  className?: string
}

const EASE: [number, number, number, number] = [0.23, 1, 0.32, 1]
const OPEN = { type: "spring", duration: 0.5, bounce: 0.12 } as const
const CLOSE = { type: "spring", duration: 0.42, bounce: 0.08 } as const
const SETTLE = { type: "spring", duration: 0.35, bounce: 0.2 } as const
/** 打开的图片四周留白，下方另留说明的位置 */
const MARGIN = 48
const MARGIN_SMALL = 12
const CAPTION_ROOM = 56
const OPEN_RADIUS = 10
/** 拖动阈值：距离（px）与速度（px/ms） */
const DISMISS_DISTANCE = 110
const DISMISS_SPEED = 0.55
const SWIPE_SPEED = 0.45
const AXIS_LOCK = 6

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

interface Frame {
  x: number
  y: number
  scale: number
  clip: string
}

/** 打开时图片在窗口中的位置：等比放入 */
function fitRect(image: LightboxImage): Rect {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const margin = vw < 640 ? MARGIN_SMALL : MARGIN
  const maxW = vw - margin * 2
  const maxH = vh - margin * 2 - CAPTION_ROOM
  const scale = Math.min(maxW / image.width, maxH / image.height)
  const width = image.width * scale
  const height = image.height * scale
  return { left: (vw - width) / 2, top: (vh - CAPTION_ROOM - height) / 2, width, height }
}

const openClip = () => `inset(0px 0px 0px 0px round ${OPEN_RADIUS}px)`

/** 让打开的图片看起来正好是缩略图的变换与裁切：从这里动画到原样即是全部技巧 */
function thumbFrame(open: Rect, thumb: DOMRect, image: LightboxImage, radius: number): Frame {
  const imageRatio = image.width / image.height
  const thumbRatio = thumb.width / thumb.height
  const coverWidth = imageRatio > thumbRatio ? thumb.height * imageRatio : thumb.width
  const scale = coverWidth / open.width
  const insetX = (open.width - thumb.width / scale) / 2
  const insetY = (open.height - thumb.height / scale) / 2
  return {
    x: thumb.left + thumb.width / 2 - (open.left + open.width / 2),
    y: thumb.top + thumb.height / 2 - (open.top + open.height / 2),
    scale,
    clip: `inset(${insetY}px ${insetX}px ${insetY}px ${insetX}px round ${radius / scale}px)`
  }
}

function isVisible(rect: DOMRect) {
  return (
    rect.bottom > 0 &&
    rect.top < window.innerHeight &&
    rect.right > 0 &&
    rect.left < window.innerWidth
  )
}

function IconButton({
  label,
  onClick,
  className,
  children,
  buttonRef,
  unavailable
}: {
  label: string
  onClick: () => void
  className?: string
  children: ReactNode
  buttonRef?: Ref<HTMLButtonElement>
  /** 变暗但仍可聚焦，焦点不会掉出查看器 */
  unavailable?: boolean
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      aria-disabled={unavailable || undefined}
      onClick={onClick}
      className={cn(
        "flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition-[background-color,opacity] duration-150 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white/70 aria-disabled:cursor-default aria-disabled:opacity-30 aria-disabled:hover:bg-white/10",
        className
      )}
    >
      {children}
    </button>
  )
}

function Chevron({ flip }: { flip?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("size-4", flip && "rotate-180")}
      fill="none"
      viewBox="0 0 16 16"
    >
      <path
        d="m6 3.5 4.5 4.5L6 12.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.6"
      />
    </svg>
  )
}

interface ViewerProps {
  images: LightboxImage[]
  index: number
  rect: Rect
  x: MotionValue<number>
  y: MotionValue<number>
  scale: MotionValue<number>
  clip: MotionValue<string>
  alpha: MotionValue<number>
  fade: MotionValue<number>
  settled: boolean
  onClose: (velocity?: { x: number; y: number }) => void
  onStep: (direction: 1 | -1) => void
}

function Viewer({
  images,
  index,
  rect,
  x,
  y,
  scale,
  clip,
  alpha,
  fade,
  settled,
  onClose,
  onStep
}: ViewerProps) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{
    id: number
    startX: number
    startY: number
    axis: "x" | "y" | null
    samples: { x: number; y: number; t: number }[]
  } | null>(null)
  const backdrop = useTransform(fade, (v) => v * 0.92)
  const image = images[index]
  const hasPrev = index > 0
  const hasNext = index < images.length - 1

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true })
  }, [])

  if (!image) return null

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!settled || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      axis: null,
      samples: [{ x: event.clientX, y: event.clientY, t: event.timeStamp }]
    }
  }

  // 向下拖：图片变小，背后的页面透出来
  const followVertical = (dx: number, dy: number) => {
    const pull = Math.min(Math.abs(dy) / window.innerHeight, 1)
    x.set(dx)
    y.set(dy)
    scale.set(1 - pull * 0.45)
    fade.set(1 - Math.min(Math.abs(dy) / 360, 1) * 0.85)
  }

  // 第一张往前、最后一张往后时只跟一点点
  const followHorizontal = (dx: number) => {
    const blocked = (dx > 0 && !hasPrev) || (dx < 0 && !hasNext)
    x.set(blocked ? dx * 0.25 : dx)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== event.pointerId) return
    const dx = event.clientX - d.startX
    const dy = event.clientY - d.startY
    if (!d.axis) {
      if (Math.hypot(dx, dy) < AXIS_LOCK) return
      d.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y"
    }
    d.samples.push({ x: event.clientX, y: event.clientY, t: event.timeStamp })
    if (d.samples.length > 5) d.samples.shift()
    if (d.axis === "y") followVertical(dx, dy)
    else followHorizontal(dx)
  }

  const releaseVertical = (dy: number, velocity: { x: number; y: number }) => {
    if (Math.abs(dy) > DISMISS_DISTANCE || Math.abs(velocity.y) > DISMISS_SPEED) {
      onClose(velocity)
      return
    }
    animate(x, 0, SETTLE)
    animate(y, 0, SETTLE)
    animate(scale, 1, SETTLE)
    animate(fade, 1, { duration: 0.2, ease: EASE })
  }

  const releaseHorizontal = (dx: number, vx: number) => {
    const far = Math.abs(dx) > rect.width * 0.22 || Math.abs(vx) > SWIPE_SPEED
    if (far && dx < 0 && hasNext) onStep(1)
    else if (far && dx > 0 && hasPrev) onStep(-1)
    else animate(x, 0, SETTLE)
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== event.pointerId) return
    drag.current = null
    const first = d.samples[0]
    const last = d.samples.at(-1) ?? first
    if (!first || !last) return
    const dt = Math.max(1, last.t - first.t)
    const velocity = { x: (last.x - first.x) / dt, y: (last.y - first.y) / dt }
    if (d.axis === "y") releaseVertical(event.clientY - d.startY, velocity)
    else if (d.axis === "x") releaseHorizontal(event.clientX - d.startX, velocity.x)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // 查看器经 portal 挂在 body 上，React 事件仍会冒泡到舞台：在这里截住，避免同时翻页
    event.stopPropagation()
    if (event.key === "Escape") {
      event.preventDefault()
      onClose()
    } else if (event.key === "ArrowRight" && hasNext) {
      onStep(1)
    } else if (event.key === "ArrowLeft" && hasPrev) {
      onStep(-1)
    } else if (event.key === "Tab") {
      // 焦点留在查看器内
      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []
      )
      const first = focusable[0]
      const last = focusable.at(-1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
  }

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: 整个查看器的按键：Esc、方向键与焦点循环
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={image.caption ?? image.alt}
      className="fixed inset-0 z-[100]"
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 bg-zinc-950"
        onClick={() => onClose()}
        style={{ opacity: backdrop }}
      />

      <motion.div
        className="absolute cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={handlePointerUp}
        style={{
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          x,
          y,
          scale,
          clipPath: clip,
          opacity: alpha,
          willChange: "transform, clip-path"
        }}
      >
        {/* biome-ignore lint/performance/noImgElement: 图片地址由宿主解析，可为任意来源 */}
        <img
          src={image.src}
          alt={image.alt}
          width={image.width}
          height={image.height}
          draggable={false}
          className="pointer-events-none h-full w-full object-cover"
        />
      </motion.div>

      <motion.div className="pointer-events-none absolute inset-0" style={{ opacity: fade }}>
        <div className="pointer-events-auto absolute top-3 right-3 flex items-center gap-3 sm:top-4 sm:right-4">
          <span className="text-sm text-white/60 tabular-nums">
            {index + 1} / {images.length}
          </span>
          <IconButton buttonRef={closeRef} label="关闭" onClick={() => onClose()}>
            <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 16 16">
              <path
                d="m4 4 8 8M12 4l-8 8"
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="1.6"
              />
            </svg>
          </IconButton>
        </div>
        <IconButton
          label="上一张"
          onClick={() => hasPrev && onStep(-1)}
          unavailable={!hasPrev}
          className="pointer-events-auto absolute top-1/2 left-4 hidden -translate-y-1/2 sm:flex"
        >
          <Chevron flip />
        </IconButton>
        <IconButton
          label="下一张"
          onClick={() => hasNext && onStep(1)}
          unavailable={!hasNext}
          className="pointer-events-auto absolute top-1/2 right-4 hidden -translate-y-1/2 sm:flex"
        >
          <Chevron />
        </IconButton>
        {image.caption ? (
          <p
            className="absolute inset-x-4 text-center text-sm text-white/80"
            style={{ top: rect.top + rect.height + 18 }}
          >
            {image.caption}
          </p>
        ) : null}
      </motion.div>
    </div>
  )
}

/** 图片网格：第一张占两行两列，点缩略图放大查看 */
export function LightboxGrid({ images, className }: LightboxGridProps) {
  const [active, setActive] = useState<number | null>(null)
  const [rect, setRect] = useState<Rect | null>(null)
  const [settled, setSettled] = useState(false)
  const [closing, setClosing] = useState(false)
  const thumbs = useRef<(HTMLButtonElement | null)[]>([])
  const closeTimer = useRef(0)
  const reduceMotion = useReducedMotion()
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const scale = useMotionValue(1)
  const clip = useMotionValue(openClip())
  const alpha = useMotionValue(1)
  const fade = useMotionValue(0)

  const frameFor = useCallback(
    (index: number, open: Rect): Frame | null => {
      const thumb = thumbs.current[index]
      const image = images[index]
      if (!thumb || !image) return null
      const box = thumb.getBoundingClientRect()
      if (!isVisible(box)) return null
      // 缩略图在缩放的舞台里：屏幕上的圆角按实际显示大小算
      const radius =
        (Number.parseFloat(getComputedStyle(thumb).borderTopLeftRadius) || 0) *
        (box.width / (thumb.offsetWidth || box.width))
      return thumbFrame(open, box, image, radius)
    },
    [images]
  )

  const open = useCallback(
    (index: number) => {
      const image = images[index]
      if (!image) return
      const target = fitRect(image)
      const from = frameFor(index, target)
      setActive(index)
      setRect(target)
      setClosing(false)
      setSettled(false)
      alpha.set(1)
      if (!from || reduceMotion) {
        x.set(0)
        y.set(0)
        scale.set(1)
        clip.set(openClip())
        fade.set(0)
        alpha.set(0)
        animate(alpha, 1, { duration: 0.18 })
        animate(fade, 1, { duration: 0.18 }).then(() => setSettled(true))
        return
      }
      x.set(from.x)
      y.set(from.y)
      scale.set(from.scale)
      clip.set(from.clip)
      fade.set(0)
      animate(x, 0, OPEN)
      animate(y, 0, OPEN)
      animate(scale, 1, OPEN)
      animate(clip, openClip(), OPEN)
      animate(fade, 1, { duration: 0.3, ease: EASE }).then(() => setSettled(true))
    },
    [alpha, clip, fade, frameFor, images, reduceMotion, scale, x, y]
  )

  const close = useCallback(
    (velocity?: { x: number; y: number }) => {
      if (active === null || !rect || closing) return
      setClosing(true)
      const index = active
      const to = frameFor(index, rect)
      const finish = () => {
        setActive(null)
        setRect(null)
        setClosing(false)
        thumbs.current[index]?.focus({ preventScroll: true })
      }
      if (!to || reduceMotion) {
        animate(alpha, 0, { duration: 0.16 })
        animate(fade, 0, { duration: 0.16 }).then(finish)
        return
      }
      // 甩出去的速度带进飞回的动画
      animate(x, to.x, { ...CLOSE, velocity: (velocity?.x ?? 0) * 1000 })
      animate(y, to.y, { ...CLOSE, velocity: (velocity?.y ?? 0) * 1000 })
      animate(scale, to.scale, CLOSE)
      animate(clip, to.clip, CLOSE)
      animate(fade, 0, { duration: 0.28, ease: EASE })
      // 裁切的弹簧最后停下，落地时再显示缩略图
      closeTimer.current = window.setTimeout(finish, 420)
    },
    [active, alpha, clip, closing, fade, frameFor, rect, reduceMotion, scale, x, y]
  )

  const step = useCallback(
    (direction: 1 | -1) => {
      if (active === null || closing) return
      const next = active + direction
      const image = images[next]
      if (!image) return
      setActive(next)
      setRect(fitRect(image))
      y.set(0)
      scale.set(1)
      clip.set(openClip())
      fade.set(1)
      if (reduceMotion) {
        x.set(0)
        alpha.set(1)
        return
      }
      // 下一张从拖来的方向滑入
      x.set(direction * 72)
      alpha.set(0)
      animate(x, 0, { duration: 0.32, ease: EASE })
      animate(alpha, 1, { duration: 0.22, ease: EASE })
    },
    [active, alpha, clip, closing, fade, images, reduceMotion, scale, x, y]
  )

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  // 查看时锁住页面滚动，窗口变化时重新放入
  useEffect(() => {
    if (active === null) return
    const image = images[active]
    if (!image) return
    const root = document.documentElement
    const previous = root.style.overflow
    root.style.overflow = "hidden"
    const onResize = () => setRect(fitRect(image))
    window.addEventListener("resize", onResize)
    return () => {
      root.style.overflow = previous
      window.removeEventListener("resize", onResize)
    }
  }, [active, images])

  return (
    <div className={cn("w-full", className)}>
      <ul className="grid grid-cols-3 gap-4">
        {images.map((image, index) => (
          <li key={image.src} className={cn(index === 0 && "col-span-2 row-span-2")}>
            <button
              ref={(node) => {
                thumbs.current[index] = node
              }}
              type="button"
              aria-label={`打开 ${image.alt}`}
              onClick={() => open(index)}
              // 打开的图片离开了格子，飞回前格子保持空着
              style={{ opacity: active === index ? 0 : 1 }}
              className="relative block aspect-square w-full overflow-hidden rounded-[24px] bg-muted outline-offset-2 focus-visible:outline-2 focus-visible:outline-foreground"
            >
              {/* biome-ignore lint/performance/noImgElement: 图片地址由宿主解析，可为任意来源 */}
              <img
                src={image.src}
                alt=""
                draggable={false}
                className="absolute inset-0 h-full w-full object-cover transition-[filter] duration-200 hover:brightness-95"
              />
            </button>
          </li>
        ))}
      </ul>
      {active !== null && rect
        ? createPortal(
            <Viewer
              images={images}
              index={active}
              rect={rect}
              x={x}
              y={y}
              scale={scale}
              clip={clip}
              alpha={alpha}
              fade={fade}
              settled={settled && !closing}
              onClose={close}
              onStep={step}
            />,
            document.body
          )
        : null}
    </div>
  )
}
