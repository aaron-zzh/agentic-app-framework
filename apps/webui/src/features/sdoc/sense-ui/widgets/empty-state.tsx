/**
 * 空状态 sense.empty-state（移植自 Kokonut UI Empty State，MIT）：
 * 一张虚线框的空白卡片，背后扇形叠着两张；标题、说明与按钮依次淡入。
 * 鼠标移到（或键盘聚焦）主按钮时，卡片微微抬起、背后两张展开，提示「点这里会多出一份」。
 * 与原版的区别：只保留空状态本身（原版的项目列表与重命名属于示例业务），两个动作由宿主传入，文案改中文，配色用主题色。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { MotionConfig, motion } from "framer-motion"
import { Plus } from "lucide-react"
import { type ReactNode, useState } from "react"
import { cn } from "../core/cn"

export interface EmptyStateAction {
  label: string
  icon?: ReactNode
  onClick: () => void
}

export interface EmptyStateProps {
  title: string
  description?: string
  /** 主动作（如新建）：悬停时抬起卡片 */
  primary: EmptyStateAction
  /** 次动作（如上传） */
  secondary?: EmptyStateAction
  className?: string
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const
const MORPH = { type: "spring", stiffness: 380, damping: 34 } as const
const TILE = "linear-gradient(135deg, #8b5cf6, #ec4899)"

const REVEAL = {
  hidden: { opacity: 0, y: 6, filter: "blur(2px)" },
  shown: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.3, ease: EASE_OUT }
  }
}

const BUTTON =
  "flex h-9 items-center gap-1.5 rounded-full px-4 font-medium text-[13px] outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/50 [&_svg]:size-4"

/** 将要新建的那张卡片，背后扇形叠着两张空白卡片 */
function Drawing({ primed }: { primed: boolean }) {
  const spread = primed ? 1.35 : 1
  return (
    <div className="relative h-[92px] w-[150px]" aria-hidden="true">
      {[-1, 1].map((side) => (
        <motion.div
          key={side}
          className="absolute inset-x-4 top-2 h-[76px] rounded-2xl border bg-muted"
          initial={{ rotate: 0, x: 0, y: 0 }}
          animate={{ rotate: side * 7.5 * spread, x: side * 22 * spread, y: 6 }}
          transition={MORPH}
        />
      ))}
      <motion.div
        className="absolute inset-x-4 top-0 flex h-[80px] flex-col justify-between border border-dashed bg-background p-3 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.25)]"
        style={{ borderRadius: 16 }}
        animate={{ y: primed ? -5 : 0 }}
        transition={MORPH}
      >
        <span
          className="flex size-7 items-center justify-center rounded-lg text-white"
          style={{ background: TILE }}
        >
          <Plus className="size-4" />
        </span>
        <span className="flex flex-col gap-1.5">
          <span className="h-1.5 w-14 rounded-full bg-muted-foreground/20" />
          <span className="h-1.5 w-9 rounded-full bg-muted-foreground/10" />
        </span>
      </motion.div>
    </div>
  )
}

export function EmptyState({ title, description, primary, secondary, className }: EmptyStateProps) {
  // 悬停或聚焦主按钮时抬起将要新建的卡片
  const [primed, setPrimed] = useState(false)
  return (
    <MotionConfig reducedMotion="user">
      <div
        className={cn(
          "flex h-full w-full flex-col items-center justify-center px-8 py-8 text-center",
          className
        )}
      >
        <Drawing primed={primed} />
        <motion.div
          initial="hidden"
          animate="shown"
          transition={{ staggerChildren: 0.05, delayChildren: 0.1 }}
        >
          <motion.p
            className="mt-6 font-semibold text-[17px] text-foreground tracking-tight"
            variants={REVEAL}
          >
            {title}
          </motion.p>
          {description && (
            <motion.p
              className="mx-auto mt-1 max-w-[280px] text-[13.5px] text-muted-foreground leading-snug"
              variants={REVEAL}
            >
              {description}
            </motion.p>
          )}
          <motion.div className="mt-5 flex items-center justify-center gap-2" variants={REVEAL}>
            <button
              type="button"
              className={cn(BUTTON, "bg-primary text-primary-foreground hover:bg-primary/90")}
              onClick={() => {
                setPrimed(false)
                primary.onClick()
              }}
              onFocus={() => setPrimed(true)}
              onBlur={() => setPrimed(false)}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") setPrimed(true)
              }}
              onPointerLeave={() => setPrimed(false)}
            >
              {primary.icon ?? <Plus />}
              {primary.label}
            </button>
            {secondary && (
              <button
                type="button"
                className={cn(BUTTON, "bg-muted text-foreground hover:bg-accent")}
                onClick={secondary.onClick}
              >
                {secondary.icon}
                {secondary.label}
              </button>
            )}
          </motion.div>
        </motion.div>
      </div>
    </MotionConfig>
  )
}
