/**
 * 保存状态 sense.save-status（原子；移植自 Kokonut UI Save Status，MIT）：
 * 一枚宽度随文字变化的胶囊，显示文档的保存状态，状态切换时文字上下滑入、宽度弹性过渡。
 * - 已保存：刚保存完显示绿色「已保存」并画出对勾，约 1.6 秒后回到灰色「保存于 几秒前」；
 * - 保存中、同步中：转圈；编辑中：小圆点；离线：「离线」或「n 项待同步」；保存失败：红色，悬停显示原因；
 * - 数字（待同步数、剩余数）变化时上下滚动。
 * 与原版的区别：只保留状态胶囊（原版的编辑框、联网开关与字数统计属于示例），状态由宿主传入，文案改中文，配色用主题色。
 * 属性见 save-status.schema.ts；代码中用 SaveStatus，组件树中用 SaveStatusWidget。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { AnimatePresence, MotionConfig, motion } from "framer-motion"
import { AlertCircle, CloudOff } from "lucide-react"
import { type ReactNode, useEffect, useRef, useState } from "react"
import type { z } from "zod"
import { cn } from "../core/cn"
import type { WidgetComponentProps } from "../core/registry"
import { useWidgetProps } from "../core/use-widget-props"
import { saveStatusPropsSchema } from "./save-status.schema"

export type SaveStatusProps = z.input<typeof saveStatusPropsSchema> & { className?: string }

const EASE_OUT = [0.23, 1, 0.32, 1] as const
/** 「已保存」保持绿色的时长 */
const FRESH_MS = 1600
/** 相对时间刷新间隔 */
const TICK_MS = 5000

function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 10) return "刚刚"
  if (s < 60) return `${Math.floor(s / 5) * 5} 秒前`
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`
  return `${Math.floor(s / 3600)} 小时前`
}

const NEUTRAL = "bg-muted text-muted-foreground"
const BUSY = "bg-sky-500/10 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"

function Spinner() {
  return (
    <svg aria-hidden="true" className="size-3 animate-spin" fill="none" viewBox="0 0 14 14">
      <circle cx={7} cy={7} opacity={0.25} r={5.5} stroke="currentColor" strokeWidth={2} />
      <path
        d="M7 1.5a5.5 5.5 0 0 1 5.5 5.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth={2}
      />
    </svg>
  )
}

/** 保存完成时画出的对勾 */
function DrawnCheck() {
  return (
    <svg aria-hidden="true" className="size-3 text-emerald-500" fill="none" viewBox="0 0 14 14">
      <motion.path
        animate={{ pathLength: 1 }}
        d="M2.8 7.3l2.7 2.6 5.7-5.8"
        initial={{ pathLength: 0 }}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        transition={{ duration: 0.25, delay: 0.1, ease: EASE_OUT }}
      />
    </svg>
  )
}

/** 数字变大时向上滚、变小时向下滚 */
function Roll({ value }: { value: number }) {
  const previous = useRef(value)
  const up = value >= previous.current
  useEffect(() => {
    previous.current = value
  }, [value])
  return (
    <span className="relative inline-flex overflow-hidden">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={value}
          initial={{ y: up ? "70%" : "-70%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={{ y: up ? "-70%" : "70%", opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

interface Look {
  key: string
  tone: string
  icon: ReactNode
  label: ReactNode
}

export function SaveStatus({
  state = "saved",
  savedAt,
  pending = 0,
  message,
  className
}: SaveStatusProps) {
  // 相对时间只在挂载后开始走，服务端与客户端首帧一致
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS)
    return () => window.clearInterval(timer)
  }, [])

  // 从其他状态变为已保存时，绿色「已保存」停留一会儿
  const [fresh, setFresh] = useState(false)
  const previous = useRef(state)
  useEffect(() => {
    const was = previous.current
    previous.current = state
    if (state !== "saved" || was === "saved") return
    setFresh(true)
    setNow(Date.now())
    const timer = window.setTimeout(() => setFresh(false), FRESH_MS)
    return () => window.clearTimeout(timer)
  }, [state])

  const look: Look = (() => {
    switch (state) {
      case "saved":
        return fresh
          ? {
              key: "fresh",
              tone: "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
              icon: <DrawnCheck />,
              label: "已保存"
            }
          : {
              key: "saved",
              tone: NEUTRAL,
              icon: <DrawnCheck />,
              label: savedAt && now ? `保存于 ${ago(savedAt, now)}` : "已保存"
            }
      case "saving":
        return { key: "saving", tone: BUSY, icon: <Spinner />, label: "保存中" }
      case "syncing":
        return {
          key: "syncing",
          tone: BUSY,
          icon: <Spinner />,
          label: (
            <>
              同步中 <Roll value={pending} />
            </>
          )
        }
      case "offline":
        return {
          key: "offline",
          tone: "bg-orange-500/10 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
          icon: <CloudOff aria-hidden="true" className="size-3" />,
          label:
            pending > 0 ? (
              <>
                <Roll value={pending} /> 项待同步
              </>
            ) : (
              "离线"
            )
        }
      case "error":
        return {
          key: "error",
          tone: "bg-destructive/10 text-destructive",
          icon: <AlertCircle aria-hidden="true" className="size-3" />,
          label: "保存失败"
        }
      default:
        return {
          key: "editing",
          tone: NEUTRAL,
          icon: <span className="size-1.5 rounded-full bg-current opacity-70" />,
          label: "编辑中"
        }
    }
  })()

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        role="status"
        aria-live="polite"
        title={state === "error" ? message : undefined}
        layout
        style={{ borderRadius: 999 }}
        transition={{ type: "spring", stiffness: 500, damping: 40 }}
        className={cn(
          "flex h-5 shrink-0 items-center overflow-hidden px-2 font-medium text-xs leading-none transition-colors duration-300",
          look.tone,
          className
        )}
      >
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={look.key}
            layout="position"
            initial={{ opacity: 0, y: 8, filter: "blur(2px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -8, filter: "blur(2px)" }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="flex items-center gap-1 whitespace-nowrap tabular-nums"
          >
            {look.icon}
            {look.label}
          </motion.span>
        </AnimatePresence>
      </motion.div>
    </MotionConfig>
  )
}

/** 组件树中的 sense.save-status：属性按 schema 校验后渲染 */
export function SaveStatusWidget({ props }: WidgetComponentProps) {
  const parsed = useWidgetProps("sense.save-status", saveStatusPropsSchema, props)
  if (!parsed) return null
  return <SaveStatus {...parsed} />
}
