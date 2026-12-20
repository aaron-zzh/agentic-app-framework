/**
 * 状态岛：报告后台任务的胶囊。随任务变化变形，鼠标悬停、键盘聚焦或轻点时展开为全部任务列表。
 * 移植自 kokonutui Status Island（MIT，@dorianbaffier，https://kokonutui.com），去掉演示部分，动画改用已安装的 framer-motion。
 *
 * - 显示最新的任务，还有其他任务时胶囊右侧标出「+N」；
 * - 完成的任务停留 dismissAfter 后经 onDismiss 移除，展开阅读期间不移除；
 * - 状态变化（而非每次进度）经 aria-live 播报。
 *
 * @example
 * <StatusIsland tasks={[{ id: "1", label: "配音", detail: "第 3 页", status: "running", progress: 0.4 }]} onDismiss={remove} />
 */

"use client"

import { AnimatePresence, MotionConfig, motion, type Transition } from "framer-motion"
import {
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState
} from "react"
import { cn } from "@/lib/utils"

export type IslandTaskStatus = "running" | "done" | "error"

export interface IslandTask {
  id: string
  /** 在做什么，如「配音」 */
  label: string
  /** 可选的补充，淡色显示在标题后 */
  detail?: string
  status: IslandTaskStatus
  /** 进行中时 0～1；进度未知时省略（转圈） */
  progress?: number
  /** 后续操作，如撤销、打开、重试 */
  action?: { label: string; onClick: () => void }
}

export interface StatusIslandProps {
  /** 旧的在前；岛上显示最后一个 */
  tasks: IslandTask[]
  /** 完成的任务显示满 dismissAfter 后调用 */
  onDismiss?: (id: string) => void
  /** 完成任务的停留毫秒数；展开期间暂停计时 */
  dismissAfter?: number
  className?: string
}

const MORPH: Transition = { type: "spring", duration: 0.45, bounce: 0.18 }
const SWAP: Transition = { duration: 0.22, ease: [0.23, 1, 0.32, 1] }
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)"

/** 数字逐位滚动到新值 */
function RollingNumber({ value }: { value: number }) {
  const text = String(value)
  return (
    <span aria-hidden="true" className="inline-flex tabular-nums">
      {text.split("").map((char, i) => {
        // 从右往左作 key：多一位时个位仍是个位
        const key = text.length - i
        const digit = Number(char)
        return (
          <span className="relative inline-block h-4 overflow-hidden" key={key}>
            <span
              className="flex flex-col transition-transform duration-200 motion-reduce:transition-none"
              style={{
                transform: `translateY(${-digit * 10}%)`,
                transitionTimingFunction: EASE_OUT
              }}
            >
              {"0123456789".split("").map((d) => (
                <span className="h-4 leading-4" key={d}>
                  {d}
                </span>
              ))}
            </span>
          </span>
        )
      })}
    </span>
  )
}

function TaskIcon({ task }: { task: IslandTask }) {
  if (task.status === "done") {
    return (
      <svg
        aria-hidden="true"
        className="size-4 shrink-0 text-emerald-400"
        fill="none"
        viewBox="0 0 16 16"
      >
        <circle cx="8" cy="8" fill="currentColor" opacity="0.18" r="8" />
        <motion.path
          animate={{ pathLength: 1 }}
          d="M4.75 8.25 7 10.5l4.25-4.75"
          initial={{ pathLength: 0 }}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.75"
          transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1], delay: 0.08 }}
        />
      </svg>
    )
  }
  if (task.status === "error") {
    return (
      <svg
        aria-hidden="true"
        className="size-4 shrink-0 text-red-400"
        fill="none"
        viewBox="0 0 16 16"
      >
        <circle cx="8" cy="8" fill="currentColor" opacity="0.18" r="8" />
        <path d="M8 4.5v4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.75" />
        <circle cx="8" cy="11.25" fill="currentColor" r="1" />
      </svg>
    )
  }
  const known = typeof task.progress === "number"
  const circumference = 2 * Math.PI * 6
  const progress = known ? Math.min(1, Math.max(0, task.progress ?? 0)) : 0.25
  return (
    <svg
      aria-hidden="true"
      className={cn(
        "size-4 shrink-0 -rotate-90",
        !known && "animate-spin motion-reduce:animate-none"
      )}
      fill="none"
      viewBox="0 0 16 16"
    >
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2" />
      <circle
        cx="8"
        cy="8"
        r="6"
        stroke="currentColor"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - progress)}
        strokeLinecap="round"
        strokeWidth="2"
        style={{ transition: `stroke-dashoffset 250ms ${EASE_OUT}` }}
      />
    </svg>
  )
}

function TaskTrailing({ task }: { task: IslandTask }) {
  if (task.action) {
    const { label, onClick } = task.action
    return (
      <button
        className="-my-1 shrink-0 rounded-full bg-white/12 px-2.5 py-1 font-medium text-white text-xs transition-colors duration-150 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white/60"
        onClick={(event) => {
          event.stopPropagation()
          onClick()
        }}
        type="button"
      >
        {label}
      </button>
    )
  }
  if (task.status === "running" && typeof task.progress === "number") {
    const percent = Math.round(Math.min(1, Math.max(0, task.progress)) * 100)
    return (
      <span className="flex shrink-0 items-center text-white/55 text-xs">
        <RollingNumber value={percent} />%
      </span>
    )
  }
  return null
}

function TaskRow({ task }: { task: IslandTask }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <TaskIcon task={task} />
      <span title={describe(task)} className="min-w-0 flex-1 truncate text-[13px] leading-4">
        {task.label}
        {task.detail ? <span className="text-white/50"> · {task.detail}</span> : null}
      </span>
      <TaskTrailing task={task} />
    </div>
  )
}

function describe(task: IslandTask) {
  return [task.label, task.detail].filter(Boolean).join("，")
}

/**
 * 收起状态胶囊内的尾部：胶囊本身是按钮，操作在这里只显示为标签，展开后的列表里才是真按钮。
 */
function TaskTrailingInert({ task }: { task: IslandTask }) {
  if (task.action) {
    return (
      <span className="-my-1 inline-block rounded-full bg-white/12 px-2.5 py-1 font-medium text-xs">
        {task.action.label}
      </span>
    )
  }
  return <TaskTrailing task={task} />
}

export function StatusIsland({
  tasks,
  onDismiss,
  dismissAfter = 4000,
  className
}: StatusIslandProps) {
  const [open, setOpen] = useState(false)
  const [announcement, setAnnouncement] = useState("")
  const doneAt = useRef(new Map<string, number>())
  const lastStatus = useRef(new Map<string, IslandTaskStatus>())
  const current = tasks.at(-1)
  const expanded = open && tasks.length > 0
  const islandRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  // 胶囊与列表互相替换：持有键盘焦点的一方把焦点交给另一方，不丢回页面
  const focusList = useRef(false)
  const focusPill = useRef(false)
  const skipOpen = useRef(false)

  useEffect(() => {
    if (expanded && focusList.current) {
      focusList.current = false
      listRef.current?.focus({ preventScroll: true })
    } else if (!expanded && focusPill.current) {
      focusPill.current = false
      skipOpen.current = true
      pillRef.current?.focus({ preventScroll: true })
    }
  }, [expanded])

  // 触屏上点别处收起列表
  useEffect(() => {
    if (!expanded) return
    const close = (event: globalThis.PointerEvent) => {
      if (!islandRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", close)
    return () => document.removeEventListener("pointerdown", close)
  }, [expanded])

  // 播报新任务与状态变化，不播报每次进度
  useEffect(() => {
    for (const task of tasks) {
      if (lastStatus.current.get(task.id) !== task.status) {
        lastStatus.current.set(task.id, task.status)
        setAnnouncement(describe(task))
      }
    }
    const ids = new Set(tasks.map((task) => task.id))
    for (const id of lastStatus.current.keys()) {
      if (!ids.has(id)) {
        lastStatus.current.delete(id)
        doneAt.current.delete(id)
      }
    }
  }, [tasks])

  // 完成的任务自行离开，但有人在看（展开）时不离开
  useEffect(() => {
    if (!onDismiss || expanded) return
    const now = Date.now()
    const timers: number[] = []
    for (const task of tasks) {
      if (task.status !== "done") continue
      const since = doneAt.current.get(task.id) ?? now
      doneAt.current.set(task.id, since)
      const left = Math.max(0, dismissAfter - (now - since))
      timers.push(window.setTimeout(() => onDismiss(task.id), left))
    }
    return () => {
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [tasks, expanded, onDismiss, dismissAfter])

  // 展开阅读时重新计时，指针离开后任务不会马上消失
  useEffect(() => {
    if (!expanded) return
    const now = Date.now()
    for (const id of doneAt.current.keys()) doneAt.current.set(id, now)
  }, [expanded])

  const handlePointerEnter = useCallback((event: PointerEvent) => {
    if (event.pointerType === "mouse") setOpen(true)
  }, [])

  const handlePointerLeave = useCallback((event: PointerEvent) => {
    if (event.pointerType === "mouse") setOpen(false)
  }, [])

  const handleBlur = useCallback((event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
  }, [])

  const handleFocus = useCallback((event: FocusEvent<HTMLDivElement>) => {
    if (skipOpen.current) {
      skipOpen.current = false
      return
    }
    if ((event.target as Node) === pillRef.current) focusList.current = true
    setOpen(true)
  }, [])

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.key === "Escape") {
      focusPill.current = Boolean(islandRef.current?.contains(document.activeElement))
      setOpen(false)
    }
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <div className={cn("relative flex flex-col items-center", className)}>
        <output aria-live="polite" className="sr-only">
          {announcement}
        </output>
        <AnimatePresence>
          {current ? (
            <motion.div
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              className="relative"
              exit={{ opacity: 0, y: 8, filter: "blur(4px)" }}
              initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
              key="island"
              transition={SWAP}
            >
              <motion.div
                className="relative overflow-hidden bg-zinc-950 text-white shadow-black/30 shadow-xl ring-1 ring-black/5 dark:bg-zinc-900 dark:shadow-black/60 dark:ring-white/10"
                layout
                onBlur={handleBlur}
                onFocus={handleFocus}
                onKeyDown={handleKeyDown}
                onPointerEnter={handlePointerEnter}
                onPointerLeave={handlePointerLeave}
                ref={islandRef}
                style={{ borderRadius: 20 }}
                transition={MORPH}
              >
                {expanded ? (
                  <motion.ul
                    animate={{ opacity: 1, filter: "blur(0px)" }}
                    aria-label="任务"
                    className="flex max-h-[50vh] w-80 max-w-[calc(100vw-2rem)] flex-col gap-3.5 overflow-y-auto px-4 py-3.5 outline-none"
                    initial={{ opacity: 0, filter: "blur(4px)" }}
                    key="list"
                    layout="position"
                    ref={listRef}
                    tabIndex={-1}
                    transition={{ ...SWAP, delay: 0.05 }}
                  >
                    {tasks.map((task) => (
                      <li key={task.id}>
                        <TaskRow task={task} />
                      </li>
                    ))}
                  </motion.ul>
                ) : (
                  <button
                    aria-expanded={false}
                    aria-label={`${describe(current)}。共 ${tasks.length} 个任务，展开全部`}
                    className="flex h-10 max-w-[min(18rem,calc(100vw-2rem))] items-center px-4 text-left focus-visible:outline-none"
                    onClick={() => setOpen(true)}
                    ref={pillRef}
                    type="button"
                  >
                    <AnimatePresence initial={false} mode="popLayout">
                      <motion.div
                        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                        className="min-w-0 flex-1"
                        exit={{ opacity: 0, y: -6, filter: "blur(4px)" }}
                        initial={{ opacity: 0, y: 6, filter: "blur(4px)" }}
                        key={`${current.id}-${current.status}`}
                        layout="position"
                        transition={SWAP}
                      >
                        <div className="flex min-w-48 items-center gap-2.5">
                          <TaskIcon task={current} />
                          <span className="min-w-0 flex-1 truncate text-[13px] leading-4">
                            {current.label}
                            {current.detail ? (
                              <span className="text-white/50"> · {current.detail}</span>
                            ) : null}
                          </span>
                          <span className="pl-3">
                            <TaskTrailingInert task={current} />
                          </span>
                          {tasks.length > 1 ? (
                            <span className="shrink-0 text-white/50 text-xs tabular-nums">
                              +{tasks.length - 1}
                            </span>
                          ) : null}
                        </div>
                      </motion.div>
                    </AnimatePresence>
                  </button>
                )}
              </motion.div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}
