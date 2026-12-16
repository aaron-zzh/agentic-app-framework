/**
 * 引导层 sense.guide-layer：最顶层的图层，按锚点突出界面上的位置，有两种模式：
 * - 向导：逐步、阻断式。遮罩挖出锚点的高亮框，旁边是说明卡片（标题、正文、进度、上一步 / 下一步 / 跳过）；
 *   换步时高亮框平滑移到下一个锚点；← → 换步，Esc 退出；步骤写了 interactive 时高亮框内可点击；
 *   锚点等待 1 秒仍找不到就跳过这一步，并经宿主 report 记一条告警；
 * - 标记：非阻断、可多个并存。锚点上一圈脉冲，旁边挂徽标（图标或短文字）；点击徽标或到期（ttl）消失。
 * 只管呈现：当前步骤、标记列表由宿主传入，换步、关闭、消失经回调交回宿主。
 * 锚点由容器的 anchor 属性或 useGuideAnchor 登记（见 core/anchor）；说明卡片用 base-ui Popover 定位到锚点元素。
 *
 * @example
 * <GuideLayer tour={{ steps, index }} marks={marks} onStep={setIndex} onClose={stop} onDismissMark={remove} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Popover } from "@base-ui/react/popover"
import { motion, useReducedMotion } from "framer-motion"
import { X } from "lucide-react"
import { type CSSProperties, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useAnchorElement } from "../core/anchor"
import { useSenseUi } from "../core/provider"
import { BUTTON_GHOST_SM, BUTTON_PRIMARY_SM } from "../core/styles"
import type { GuideMark, GuidePlacement, GuideStep } from "./guide-layer.schema"

/** 正在进行的向导：步骤与当前步 */
export interface GuideTour {
  steps: GuideStep[]
  index: number
}

/** 带标识的标记，宿主按 id 移除 */
export interface GuideMarkItem extends GuideMark {
  id: string
}

export interface GuideLayerProps {
  tour?: GuideTour | null
  marks?: GuideMarkItem[]
  /** 换到第 index 步 */
  onStep?: (index: number) => void
  /** 向导结束：finished 为 true 表示走完最后一步，false 为跳过或 Esc */
  onClose?: (finished: boolean) => void
  onDismissMark?: (id: string) => void
}

/** 高亮框比锚点外扩的像素 */
const PAD = 6
const MISSING_WAIT = 1000

interface Box {
  x: number
  y: number
  width: number
  height: number
}

function sameBox(a: Box | null, b: Box) {
  return a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

/**
 * 锚点元素在视口中的矩形：逐帧读取，只在变化时更新，
 * 锚点随滚动、收起展开动画、拖动调大小移动时高亮框与徽标跟着走。
 */
function useElementBox(element: HTMLElement | null): Box | null {
  const [box, setBox] = useState<Box | null>(null)

  useEffect(() => {
    if (!element) {
      setBox(null)
      return
    }
    let frame = 0
    const read = () => {
      const rect = element.getBoundingClientRect()
      const next = { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
      setBox((current) => (sameBox(current, next) ? current : next))
      frame = requestAnimationFrame(read)
    }
    read()
    return () => cancelAnimationFrame(frame)
  }, [element])

  return box
}

/** 锚点存在但不可见（宽高为 0 或在视口外，如所在区域已收起）时按缺失处理 */
function visible(box: Box | null): box is Box {
  return (
    box !== null &&
    box.width > 0 &&
    box.height > 0 &&
    box.x + box.width > 0 &&
    box.y + box.height > 0 &&
    box.x < window.innerWidth &&
    box.y < window.innerHeight
  )
}

/**
 * 遮罩与高亮框：SVG 遮罩挖洞负责外观；拦截点击另用透明层——
 * 非交互步骤整屏拦截，交互步骤只拦截洞外四块，洞内可点击。
 */
function Spotlight({ box, interactive }: { box: Box; interactive: boolean }) {
  const reduced = useReducedMotion() === true
  // SVG 的 x、y 在 framer-motion 中是位移变换，属性要用 attrX、attrY
  const hole = {
    attrX: box.x - PAD,
    attrY: box.y - PAD,
    width: box.width + PAD * 2,
    height: box.height + PAD * 2
  }
  const transition = reduced
    ? { duration: 0 }
    : { type: "spring" as const, duration: 0.4, bounce: 0 }
  const blockers: [string, CSSProperties][] = interactive
    ? [
        ["top", { left: 0, top: 0, right: 0, height: hole.attrY }],
        ["bottom", { left: 0, top: hole.attrY + hole.height, right: 0, bottom: 0 }],
        ["left", { left: 0, top: hole.attrY, width: hole.attrX, height: hole.height }],
        ["right", { left: hole.attrX + hole.width, top: hole.attrY, right: 0, height: hole.height }]
      ]
    : [["all", { inset: 0 }]]

  return (
    <div className="fixed inset-0 z-[100]">
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full">
        <defs>
          <mask id="sense-guide-mask">
            <rect width="100%" height="100%" fill="white" />
            <motion.rect
              initial={false}
              animate={hole}
              transition={transition}
              rx={10}
              fill="black"
            />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgb(0 0 0 / 0.5)" mask="url(#sense-guide-mask)" />
        <motion.rect
          initial={false}
          animate={hole}
          transition={transition}
          rx={10}
          fill="none"
          className="stroke-primary"
          strokeWidth={2}
        />
      </svg>
      {blockers.map(([key, style]) => (
        <div key={key} className="absolute" style={style} />
      ))}
    </div>
  )
}

function TourStep({
  tour,
  onStep,
  onClose
}: {
  tour: GuideTour
  onStep: (index: number) => void
  onClose: (finished: boolean) => void
}) {
  const { report, icon } = useSenseUi()
  const { steps, index } = tour
  const step = steps[index]
  const element = useAnchorElement(step?.anchor)
  const box = useElementBox(element)
  const shown = visible(box)
  const last = index === steps.length - 1

  const next = () => (last ? onClose(true) : onStep(index + 1))
  const prev = () => index > 0 && onStep(index - 1)

  // 锚点等一会儿仍不可见就跳过这一步
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只按步骤与可见性重新计时
  useEffect(() => {
    if (shown || !step) return
    const timer = window.setTimeout(() => {
      report("引导", `向导第 ${index + 1} 步的锚点 ${step.anchor} 不在界面上，已跳过`)
      next()
    }, MISSING_WAIT)
    return () => window.clearTimeout(timer)
  }, [shown, index, step])

  // biome-ignore lint/correctness/useExhaustiveDependencies: 按当前步重新绑定
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose(false)
      else if (event.key === "ArrowRight") next()
      else if (event.key === "ArrowLeft") prev()
      else return
      event.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [index, steps])

  if (!step || !shown) return null
  const Icon = step.icon ? icon(step.icon) : null

  return (
    <>
      <Spotlight box={box} interactive={step.interactive} />
      {/* 换步时以步骤为键重建，卡片重新定位并播放出现动画；外部点击不关闭向导 */}
      <Popover.Root key={index} open modal={false}>
        <Popover.Portal>
          <Popover.Positioner
            anchor={element}
            side={step.placement}
            sideOffset={PAD + 8}
            collisionPadding={12}
            className="z-[101]"
          >
            <Popover.Popup
              aria-label={step.title}
              className="w-72 rounded-xl border bg-popover p-4 text-popover-foreground shadow-xl outline-none transition-[opacity,transform] duration-200 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0"
            >
              <div className="flex items-start gap-2">
                {Icon && <Icon className="mt-0.5 size-4 shrink-0 text-primary" />}
                <h2 className="flex-1 font-medium text-sm">{step.title}</h2>
                <button
                  type="button"
                  aria-label="退出向导"
                  onClick={() => onClose(false)}
                  className="-mt-1 -mr-1 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              {step.body && (
                <p className="mt-1.5 text-muted-foreground text-sm leading-relaxed">{step.body}</p>
              )}
              <div className="mt-4 flex items-center gap-1">
                <span className="mr-auto text-muted-foreground text-xs tabular-nums">
                  {index + 1} / {steps.length}
                </span>
                {index > 0 ? (
                  <button type="button" className={BUTTON_GHOST_SM} onClick={prev}>
                    上一步
                  </button>
                ) : (
                  <button type="button" className={BUTTON_GHOST_SM} onClick={() => onClose(false)}>
                    跳过
                  </button>
                )}
                <button type="button" className={BUTTON_PRIMARY_SM} onClick={next}>
                  {last ? "完成" : "下一步"}
                </button>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </>
  )
}

/** 徽标相对锚点矩形的位置：贴在指定一侧的正中，外扩 8px */
function badgeStyle(box: Box, placement: GuidePlacement): CSSProperties {
  const gap = PAD + 8
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  switch (placement) {
    case "top":
      return { left: cx, top: box.y - gap, transform: "translate(-50%, -100%)" }
    case "bottom":
      return { left: cx, top: box.y + box.height + gap, transform: "translate(-50%, 0)" }
    case "left":
      return { left: box.x - gap, top: cy, transform: "translate(-100%, -50%)" }
    default:
      return { left: box.x + box.width + gap, top: cy, transform: "translate(0, -50%)" }
  }
}

function Mark({ mark, onDismiss }: { mark: GuideMarkItem; onDismiss: (id: string) => void }) {
  const { icon } = useSenseUi()
  const box = useElementBox(useAnchorElement(mark.anchor))
  const { id, ttl } = mark

  useEffect(() => {
    if (!ttl) return
    const timer = window.setTimeout(() => onDismiss(id), ttl)
    return () => window.clearTimeout(timer)
  }, [id, ttl, onDismiss])

  if (!visible(box)) return null
  const Icon = mark.icon ? icon(mark.icon) : null
  return (
    <>
      {/* 脉冲圈只做提示，不拦截点击 */}
      <span
        aria-hidden="true"
        className="pointer-events-none fixed rounded-[10px] ring-2 ring-primary"
        style={{
          left: box.x - PAD,
          top: box.y - PAD,
          width: box.width + PAD * 2,
          height: box.height + PAD * 2
        }}
      >
        <span className="absolute inset-0 animate-ping rounded-[10px] ring-2 ring-primary/60" />
      </span>
      <button
        type="button"
        onClick={() => onDismiss(id)}
        aria-label={mark.text ? `${mark.text}（点击关闭）` : "关闭标记"}
        className="pointer-events-auto fixed flex items-center gap-1 whitespace-nowrap rounded-full bg-primary px-2.5 py-1 font-medium text-primary-foreground text-xs shadow-lg"
        style={badgeStyle(box, mark.placement)}
      >
        {Icon && <Icon className="size-3.5" />}
        {mark.text}
      </button>
    </>
  )
}

const NOOP = () => {}

export function GuideLayer({
  tour,
  marks = [],
  onStep = NOOP,
  onClose = NOOP,
  onDismissMark = NOOP
}: GuideLayerProps) {
  if (!tour && marks.length === 0) return null
  return createPortal(
    <>
      {marks.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-[90]">
          {marks.map((mark) => (
            <Mark key={mark.id} mark={mark} onDismiss={onDismissMark} />
          ))}
        </div>
      )}
      {tour && <TourStep tour={tour} onStep={onStep} onClose={onClose} />}
    </>,
    document.body
  )
}
