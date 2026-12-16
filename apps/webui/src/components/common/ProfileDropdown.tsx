"use client"

/**
 * 账号菜单：点击头像，菜单从头像所在的矩形展开（裁剪动画），头像随之移到菜单头部，关闭时收回。
 * 菜单含在线状态、主题、入口列表与长按退出；上下键换行，左右键在同一行的选项间移动，Esc 关闭。
 * 外观与交互参考 Kokonut UI Profile Dropdown（MIT），按本项目主题色自行实现，去掉了多账号切换。
 * 菜单经 portal 挂到 body，以免被顶栏的裁剪与 backdrop-filter 截断或改变定位。
 *
 * @author AaronZZH & Kiro
 */

import {
  animate,
  motion,
  type Transition,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion
} from "framer-motion"
import { LogOut, Monitor, Moon, Sun } from "lucide-react"
import Link from "next/link"
import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from "react"
import { createPortal } from "react-dom"
import { cn } from "@/lib/utils"

export interface ProfileAccount {
  name: string
  email?: string
  /** 头像地址；缺省或加载失败时显示名字首字 */
  avatar?: string
  /** 菜单头部右侧的套餐名，如「Pro」 */
  plan?: string
}

export type ProfileStatus = "online" | "away" | "busy"
export type ProfileTheme = "light" | "dark" | "system"

export interface ProfileMenuItem {
  label: string
  icon?: ReactNode
  /** 右侧的弱化文字，如快捷键 */
  value?: string
  /** 有地址时渲染为链接，否则为按钮 */
  href?: string
  /** 在新标签页打开 */
  external?: boolean
  onSelect?: () => void
}

export interface ProfileDropdownProps {
  account: ProfileAccount
  /** 状态、主题两行之后的入口 */
  items?: ProfileMenuItem[]
  theme?: ProfileTheme
  onThemeChange?: (theme: ProfileTheme) => void
  /** 受控状态；不传时只存在组件内 */
  status?: ProfileStatus
  onStatusChange?: (status: ProfileStatus) => void
  /** 长按「退出登录」满 holdDuration 毫秒后调用 */
  onSignOut?: () => void
  holdDuration?: number
  className?: string
}

const STATUSES: { id: ProfileStatus; label: string; name: string; dot: string }[] = [
  { id: "online", label: "在线", name: "在线", dot: "bg-emerald-500" },
  { id: "away", label: "离开", name: "离开", dot: "bg-amber-400" },
  { id: "busy", label: "勿扰", name: "请勿打扰", dot: "bg-red-500" }
]

const THEMES = [
  { id: "light", label: "浅色", Icon: Sun },
  { id: "dark", label: "深色", Icon: Moon },
  { id: "system", label: "跟随系统", Icon: Monitor }
] as const

const WHITESPACE = /\s+/
const PANEL_W = 288
const RADIUS = 16
const SPRING: Transition = { type: "spring", duration: 0.3, bounce: 0 }
const INDICATOR_SPRING: Transition = { type: "spring", duration: 0.25, bounce: 0 }
const INSTANT: Transition = { duration: 0 }
const EASE_OUT = [0.23, 1, 0.32, 1] as const
const NAV_KEYS = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"])

const ITEM_CLASS =
  "flex w-full cursor-default items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-foreground/80 text-sm outline-none transition-colors duration-100 focus:bg-accent focus:text-accent-foreground"

type Phase = "closed" | "open" | "closing"
type Via = "pointer" | "keyboard"

function initialsOf(name: string) {
  return name
    .split(WHITESPACE)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase()
}

function viaOf(event: MouseEvent): Via {
  // 回车或空格触发的 click 不带指针信息
  return event.detail === 0 ? "keyboard" : "pointer"
}

function menuItems(root: HTMLElement | null) {
  if (!root) return []
  return Array.from(root.querySelectorAll<HTMLElement>("[data-menu-item]"))
}

function sideTarget(items: HTMLElement[], current: HTMLElement, step: number) {
  const row = items.filter((item) => item.dataset.row === current.dataset.row)
  if (row.length < 2) return
  const index = row.indexOf(current)
  return row[(index + step + row.length) % row.length]
}

function rowTarget(items: HTMLElement[], current: HTMLElement, step: number) {
  const rows = [...new Set(items.map((item) => item.dataset.row))]
  const index = rows.indexOf(current.dataset.row)
  const next = rows[(index + step + rows.length) % rows.length]
  const candidates = items.filter((item) => item.dataset.row === next)
  return candidates.find((item) => item.getAttribute("aria-checked") === "true") ?? candidates[0]
}

/** 方向键的落点：上下换行，左右在同一行的单选项间移动 */
function nextTarget(items: HTMLElement[], active: Element | null, key: string) {
  if (key === "Home") return items[0]
  if (key === "End") return items.at(-1)
  const current = items.find((item) => item === active)
  if (!current) return key === "ArrowUp" ? items.at(-1) : items[0]
  if (key === "ArrowLeft" || key === "ArrowRight") {
    return sideTarget(items, current, key === "ArrowRight" ? 1 : -1)
  }
  return rowTarget(items, current, key === "ArrowDown" ? 1 : -1)
}

function useControllable<T>(value: T | undefined, fallback: T, onChange?: (next: T) => void) {
  const [local, setLocal] = useState(fallback)
  const set = (next: T) => {
    setLocal(next)
    onChange?.(next)
  }
  return [value ?? local, set] as const
}

function Avatar({
  account,
  status,
  className
}: {
  account: ProfileAccount
  status?: ProfileStatus
  className?: string
}) {
  const dot = STATUSES.find((entry) => entry.id === status)?.dot
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid shrink-0 select-none place-items-center rounded-full bg-muted font-medium text-[11px] text-muted-foreground tracking-wide",
        className
      )}
    >
      {initialsOf(account.name)}
      {account.avatar ? (
        // 图片盖在首字之上，加载失败时首字仍可见
        <span
          className="absolute inset-0 rounded-full bg-center bg-cover"
          style={{ backgroundImage: `url(${JSON.stringify(account.avatar)})` }}
        />
      ) : null}
      {dot ? (
        <span
          className={cn(
            "absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-popover transition-colors duration-200",
            dot
          )}
        />
      ) : null}
    </span>
  )
}

function Separator() {
  return <hr className="mx-2.5 my-1.5 h-px border-0 bg-border" />
}

/** 长按退出：按住时反色层从左向右铺满，铺满即退出；中途松开提示继续按住 */
function HoldSignOut({
  duration,
  onComplete
}: {
  duration: number
  onComplete: (via: Via) => void
}) {
  const [holding, setHolding] = useState(false)
  const [done, setDone] = useState(false)
  const [nudge, setNudge] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const nudgeTimer = useRef<number | undefined>(undefined)

  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      window.clearTimeout(nudgeTimer.current)
    },
    []
  )

  const start = (via: Via) => {
    if (timer.current !== undefined || done) return
    window.clearTimeout(nudgeTimer.current)
    setNudge(false)
    setHolding(true)
    timer.current = window.setTimeout(() => {
      timer.current = undefined
      setHolding(false)
      setDone(true)
      onComplete(via)
    }, duration)
  }

  const cancel = () => {
    if (timer.current === undefined) return
    window.clearTimeout(timer.current)
    timer.current = undefined
    setHolding(false)
    setNudge(true)
    nudgeTimer.current = window.setTimeout(() => setNudge(false), 1400)
  }

  const label = (
    <>
      <LogOut className="size-4" />
      <span className="flex-1">退出登录</span>
      <span className="text-xs opacity-60">{nudge ? "继续按住" : "按住"}</span>
    </>
  )

  return (
    <button
      className={cn(ITEM_CLASS, "relative touch-none select-none")}
      data-menu-item=""
      data-row="sign-out"
      onBlur={cancel}
      onClick={(event) => event.preventDefault()}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          if (!event.repeat) start("keyboard")
        }
      }}
      onKeyUp={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          cancel()
        }
      }}
      onPointerCancel={cancel}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        start("pointer")
      }}
      onPointerUp={cancel}
      role="menuitem"
      tabIndex={-1}
      type="button"
    >
      {label}
      <span className="sr-only">，按住以确认</span>
      {/* 反色层：同一行内容的反色副本，从左向右露出 */}
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center gap-2.5 rounded-[10px] bg-foreground px-2.5 text-background"
        style={{
          clipPath: holding || done ? "inset(0 0 0 0 round 10px)" : "inset(0 100% 0 0 round 10px)",
          transition: holding
            ? `clip-path ${duration}ms linear`
            : "clip-path 240ms cubic-bezier(0.23, 1, 0.32, 1)"
        }}
      >
        {label}
      </span>
    </button>
  )
}

function StatusRow({
  status,
  onChange
}: {
  status: ProfileStatus
  onChange: (status: ProfileStatus) => void
}) {
  return (
    <fieldset
      aria-label="状态"
      className="m-0 flex min-w-0 items-center justify-between border-0 py-1 pr-1 pl-2.5"
    >
      <span className="text-muted-foreground text-sm">状态</span>
      <span className="flex">
        {STATUSES.map((entry) => {
          const checked = entry.id === status
          return (
            <button
              aria-checked={checked}
              aria-label={entry.name}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-muted-foreground text-xs outline-none transition-colors duration-100 focus:bg-accent aria-checked:text-foreground"
              data-menu-item=""
              data-row="status"
              key={entry.id}
              onClick={() => onChange(entry.id)}
              role="menuitemradio"
              tabIndex={-1}
              type="button"
            >
              <span
                className={cn(
                  "size-2 rounded-full transition-colors duration-200",
                  checked ? entry.dot : "bg-muted-foreground/30"
                )}
              />
              {entry.label}
            </button>
          )
        })}
      </span>
    </fieldset>
  )
}

function ThemeRow({
  uid,
  theme,
  onChange,
  reduced
}: {
  uid: string
  theme: ProfileTheme
  onChange: (theme: ProfileTheme) => void
  reduced: boolean
}) {
  return (
    <fieldset
      aria-label="主题"
      className="m-0 flex min-w-0 items-center justify-between border-0 py-1 pr-1 pl-2.5"
    >
      <span className="text-muted-foreground text-sm">主题</span>
      <span className="flex rounded-[10px] bg-muted p-0.5">
        {THEMES.map(({ id, label, Icon }) => {
          const checked = id === theme
          return (
            <button
              aria-checked={checked}
              aria-label={label}
              className="relative grid h-7 w-9 place-items-center rounded-lg text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-checked:text-foreground"
              data-menu-item=""
              data-row="theme"
              key={id}
              onClick={() => onChange(id)}
              role="menuitemradio"
              tabIndex={-1}
              type="button"
            >
              {checked ? (
                <motion.span
                  className="absolute inset-0 rounded-lg bg-background shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                  layoutId={`${uid}-theme`}
                  transition={reduced ? INSTANT : INDICATOR_SPRING}
                />
              ) : null}
              <Icon className="relative size-3.5" />
            </button>
          )
        })}
      </span>
    </fieldset>
  )
}

function MenuItem({
  item,
  index,
  onSelect
}: {
  item: ProfileMenuItem
  index: number
  onSelect: (event: MouseEvent, run?: () => void) => void
}) {
  const inner = (
    <>
      <span className="text-muted-foreground">{item.icon}</span>
      <span className="flex-1">{item.label}</span>
      {item.value ? <span className="text-muted-foreground text-xs">{item.value}</span> : null}
    </>
  )
  const common = {
    className: ITEM_CLASS,
    "data-menu-item": "",
    "data-row": `item-${index}`,
    onClick: (event: MouseEvent) => onSelect(event, item.onSelect),
    role: "menuitem",
    tabIndex: -1
  } as const
  if (item.href && item.external) {
    return (
      <a {...common} href={item.href} rel="noopener noreferrer" target="_blank">
        {inner}
      </a>
    )
  }
  if (item.href) {
    return (
      <Link {...common} href={item.href}>
        {inner}
      </Link>
    )
  }
  return (
    <button {...common} type="button">
      {inner}
    </button>
  )
}

export function ProfileDropdown({
  account,
  items = [],
  theme: themeProp,
  onThemeChange,
  status: statusProp,
  onStatusChange,
  onSignOut,
  holdDuration = 1200,
  className
}: ProfileDropdownProps) {
  const uid = useId()
  const reduced = useReducedMotion() === true
  const [phase, setPhase] = useState<Phase>("closed")
  const [instant, setInstant] = useState(false)
  const [openSeq, setOpenSeq] = useState(0)
  /** 菜单右上角贴住头像右上角，打开时按头像位置算出 */
  const [anchor, setAnchor] = useState({ top: 0, left: 0 })
  const [theme, setTheme] = useControllable(themeProp, "system", onThemeChange)
  const [status, setStatus] = useControllable(statusProp, "online", onStatusChange)

  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLDivElement>(null)
  const phaseRef = useRef<Phase>("closed")
  phaseRef.current = phase
  const openIntent = useRef<{ focus: "first" | "last" | "menu"; resume: boolean }>({
    focus: "menu",
    resume: false
  })
  const closeSeq = useRef(0)
  const targetH = useRef(0)

  // 菜单的可见框：边框层、底色层与内容都按它裁剪，菜单因此从头像的矩形里长出来，逐帧不触发布局
  const w = useMotionValue(0)
  const h = useMotionValue(0)
  const bodyOpacity = useMotionValue(1)
  const outerClip = useMotionTemplate`inset(0px 0px calc(100% - ${h}px) calc(100% - ${w}px) round ${RADIUS}px)`
  const innerClip = useMotionTemplate`inset(1px 1px calc(100% - ${h}px + 1px) calc(100% - ${w}px + 1px) round ${RADIUS - 1}px)`

  const sharedTransition = instant ? INSTANT : SPRING
  const sharedInPanel = phase === "open"
  const menuId = `${uid}-menu`

  const openMenu = (via: Via, focus: "first" | "last" | "menu") => {
    const trigger = triggerRef.current
    if (phaseRef.current === "open" || !trigger) return
    const rect = trigger.getBoundingClientRect()
    setAnchor({ top: rect.top, left: rect.right - PANEL_W })
    openIntent.current = { focus, resume: phaseRef.current === "closing" }
    closeSeq.current += 1
    setInstant(via === "keyboard" || reduced)
    setPhase("open")
    setOpenSeq((seq) => seq + 1)
  }

  const closeMenu = (via: Via, returnFocus: boolean) => {
    if (phaseRef.current !== "open") return
    const trigger = triggerRef.current
    if (returnFocus) trigger?.focus({ preventScroll: true })
    if (via === "keyboard" || reduced || !trigger) {
      setInstant(true)
      setPhase("closed")
      return
    }
    setInstant(false)
    setPhase("closing")
    const seq = ++closeSeq.current
    animate(bodyOpacity, 0, { duration: 0.12, ease: EASE_OUT })
    animate(w, trigger.offsetWidth, SPRING)
    animate(h, trigger.offsetHeight, SPRING).then(() => {
      if (closeSeq.current === seq) setPhase("closed")
    })
  }

  const select = (event: MouseEvent, run?: () => void) => {
    run?.()
    closeMenu(viaOf(event), true)
  }

  // 打开：裁剪框先对齐头像，再弹到菜单大小；键盘打开直接到位
  // biome-ignore lint/correctness/useExhaustiveDependencies: 每次打开只跑一次
  useLayoutEffect(() => {
    const trigger = triggerRef.current
    const main = mainRef.current
    if (openSeq === 0 || phaseRef.current !== "open" || !trigger || !main) return
    targetH.current = main.offsetHeight
    if (instant) {
      w.jump(PANEL_W)
      h.jump(targetH.current)
      bodyOpacity.jump(1)
    } else {
      if (!openIntent.current.resume) {
        w.jump(trigger.offsetWidth)
        h.jump(trigger.offsetHeight)
        bodyOpacity.jump(0)
      }
      animate(w, PANEL_W, SPRING)
      animate(h, targetH.current, SPRING)
      animate(bodyOpacity, 1, { duration: 0.2, delay: 0.05, ease: EASE_OUT })
    }
    const list = menuItems(main)
    const targets = {
      first: list[0],
      last: list.at(-1),
      menu: main.querySelector<HTMLElement>("[role=menu]")
    }
    targets[openIntent.current.focus]?.focus({ preventScroll: true })
  }, [openSeq])

  // 打开期间内容高度变化时，裁剪框跟着弹到新高度
  // biome-ignore lint/correctness/useExhaustiveDependencies: 观察器只读 ref
  useEffect(() => {
    const main = mainRef.current
    if (phase !== "open" || !main) return
    const observer = new ResizeObserver(() => {
      if (phaseRef.current !== "open") return
      const next = main.offsetHeight
      if (Math.abs(next - targetH.current) < 0.5) return
      targetH.current = next
      animate(h, next, reduced ? INSTANT : SPRING)
    })
    observer.observe(main)
    return () => observer.disconnect()
  }, [phase])

  // 在头像与菜单之外按下即收起；窗口尺寸变化时位置失效，直接关闭
  // biome-ignore lint/correctness/useExhaustiveDependencies: closeMenu 只读 ref
  useEffect(() => {
    if (phase !== "open") return
    const onDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return
      closeMenu("pointer", false)
    }
    const onResize = () => closeMenu("keyboard", false)
    document.addEventListener("pointerdown", onDown, true)
    window.addEventListener("resize", onResize)
    return () => {
      document.removeEventListener("pointerdown", onDown, true)
      window.removeEventListener("resize", onResize)
    }
  }, [phase])

  const onPanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault()
      closeMenu("keyboard", true)
      return
    }
    if (!NAV_KEYS.has(event.key)) return
    event.preventDefault()
    nextTarget(menuItems(mainRef.current), document.activeElement, event.key)?.focus({
      preventScroll: true
    })
  }

  // 悬停即聚焦，指针与键盘共用一个高亮
  const onPanelPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return
    const item = (event.target as HTMLElement).closest<HTMLElement>("[data-menu-item]")
    if (item && document.activeElement !== item) item.focus({ preventScroll: true })
  }

  // 菜单头部：头像（与按钮里的头像共享 layoutId，打开时移过来）、名字、邮箱与套餐
  const renderHeader = () => (
    <div className="flex items-start justify-between px-2.5 pt-2.5 pb-3">
      <span className="flex min-w-0 flex-col items-start gap-3">
        <motion.span
          className={cn("relative z-20 block", !sharedInPanel && "invisible")}
          key={sharedInPanel ? "avatar-shared" : "avatar-static"}
          layoutId={sharedInPanel ? `${uid}-avatar` : undefined}
          transition={sharedTransition}
        >
          <Avatar account={account} className="size-10" status={status} />
        </motion.span>
        <motion.span className="flex min-w-0 flex-col" style={{ opacity: bodyOpacity }}>
          <span className="truncate font-medium text-sm leading-5">{account.name}</span>
          {account.email ? (
            <span className="truncate text-muted-foreground text-xs leading-4">
              {account.email}
            </span>
          ) : null}
        </motion.span>
      </span>
      {account.plan ? (
        <motion.span
          className="shrink-0 pt-0.5 text-muted-foreground text-xs"
          style={{ opacity: bodyOpacity }}
        >
          {account.plan}
        </motion.span>
      ) : null}
    </div>
  )

  const renderPanel = () => (
    <div
      className="pointer-events-none fixed z-50"
      style={{ top: anchor.top, left: anchor.left, width: PANEL_W }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 [filter:drop-shadow(0_12px_24px_rgb(0_0_0/0.08))_drop-shadow(0_2px_4px_rgb(0_0_0/0.04))] dark:[filter:drop-shadow(0_12px_28px_rgb(0_0_0/0.5))]"
      >
        <motion.div className="absolute inset-0 bg-border" style={{ clipPath: outerClip }} />
        <motion.div className="absolute inset-0 bg-popover" style={{ clipPath: innerClip }} />
      </div>
      <motion.div
        className={cn("relative text-popover-foreground", sharedInPanel && "pointer-events-auto")}
        onKeyDown={onPanelKeyDown}
        onPointerMove={onPanelPointerMove}
        ref={panelRef}
        style={{ clipPath: innerClip }}
      >
        <div className="p-1.5" ref={mainRef}>
          {renderHeader()}
          <motion.div
            aria-label={account.name}
            className="outline-none"
            id={menuId}
            role="menu"
            style={{ opacity: bodyOpacity }}
            tabIndex={-1}
          >
            <StatusRow onChange={setStatus} status={status} />
            <ThemeRow onChange={setTheme} reduced={reduced} theme={theme} uid={uid} />
            {items.length > 0 ? <Separator /> : null}
            {items.map((item, index) => (
              <MenuItem index={index} item={item} key={item.label} onSelect={select} />
            ))}
            <Separator />
            <HoldSignOut
              duration={holdDuration}
              onComplete={(via) => {
                onSignOut?.()
                closeMenu(via, true)
              }}
            />
          </motion.div>
        </div>
      </motion.div>
    </div>
  )

  return (
    <>
      <button
        aria-controls={sharedInPanel ? menuId : undefined}
        aria-expanded={sharedInPanel}
        aria-haspopup="menu"
        aria-label={`账号菜单：${account.name}`}
        className={cn(
          "grid size-9 place-items-center rounded-full outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
          className
        )}
        onClick={(event) => {
          const via = viaOf(event)
          openMenu(via, via === "keyboard" ? "first" : "menu")
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            openMenu("keyboard", event.key === "ArrowDown" ? "first" : "last")
          }
        }}
        ref={triggerRef}
        type="button"
      >
        {/* 关闭时头像在这里；打开时同一 layoutId 的头像移到菜单头部，这里只留占位 */}
        <motion.span
          className={cn("relative z-20 block", sharedInPanel && "invisible")}
          key={sharedInPanel ? "avatar-static" : "avatar-shared"}
          layoutId={sharedInPanel ? undefined : `${uid}-avatar`}
          transition={sharedTransition}
        >
          <Avatar account={account} className="size-7" status={status} />
        </motion.span>
      </button>
      {phase === "closed" ? null : createPortal(renderPanel(), document.body)}
    </>
  )
}
