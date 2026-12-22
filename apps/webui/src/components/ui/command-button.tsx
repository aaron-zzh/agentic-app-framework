/**
 * 命令按钮：快捷键画成实体键帽的按钮，快捷键真实可用：在页面任意处按下时键帽随按键下沉，组合匹配时点击按钮。
 * 移植自 kokonutui Command Button（MIT，@dorianbaffier，https://kokonutui.com），颜色改用本项目主题变量。
 *
 * - shortcut：以 + 连接，mod 在 Mac 上为 ⌘、其他平台为 Ctrl，另有 ctrl、alt、shift 与一个键，如 "mod+k"；
 * - global 为 true 时在整个页面监听；不含 mod、ctrl、alt 的快捷键在输入框里打字时忽略；
 * - 平台在服务端未知，键帽先透明、读到平台后淡入，避免 ⌘ 与 Ctrl 当面切换。
 *
 * @example
 * <CommandButton shortcut="mod+k" onClick={open}>命令</CommandButton>
 */

"use client"

import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

type Modifier = "mod" | "ctrl" | "alt" | "shift"

interface ParsedShortcut {
  modifiers: Modifier[]
  key: string
}

export interface CommandButtonProps extends ComponentProps<"button"> {
  children?: ReactNode
  /** 快捷键，以 + 连接，如 "mod+k" */
  shortcut?: string
  /** 在整个页面监听快捷键 */
  global?: boolean
}

const APPLE_PLATFORM = /mac|iphone|ipad|ipod/i
const MODIFIERS = new Set<Modifier>(["mod", "ctrl", "alt", "shift"])

const parseShortcut = (shortcut: string): ParsedShortcut => {
  const parts = shortcut
    .toLowerCase()
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean)
  const modifiers = parts.filter((part): part is Modifier => MODIFIERS.has(part as Modifier))
  const key = parts.find((part) => !MODIFIERS.has(part as Modifier)) ?? "k"
  return { modifiers, key }
}

const MAC_LABELS: Record<Modifier, string> = { mod: "⌘", ctrl: "⌃", alt: "⌥", shift: "⇧" }
const PC_LABELS: Record<Modifier, string> = {
  mod: "Ctrl",
  ctrl: "Ctrl",
  alt: "Alt",
  shift: "Shift"
}
// aria-keyshortcuts 用 KeyboardEvent.key 的名称：Meta 而不是 Command
const ARIA_KEYS: Record<Modifier, [mac: string, pc: string]> = {
  mod: ["Meta", "Control"],
  ctrl: ["Control", "Control"],
  alt: ["Alt", "Alt"],
  shift: ["Shift", "Shift"]
}

const ariaKey = (key: string) => {
  if (key === "enter") return "Enter"
  if (key === "space") return "Space"
  return key.length === 1 ? key.toUpperCase() : key
}

const keyLabel = (key: string) => {
  if (key === "enter") return "↵"
  if (key === "space") return "Space"
  return key.length === 1 ? key.toUpperCase() : key
}

// 同时按物理键匹配：Mac 上 Option 会改变 event.key（Option+K 输出 "˚"）
const isKey = (event: KeyboardEvent, key: string) => {
  const pressed = event.key.toLowerCase()
  if (key === "space") return event.code === "Space"
  return pressed === key || event.code === `Key${key.toUpperCase()}` || event.code === `Digit${key}`
}

const isModifierDown = (modifier: Modifier, event: KeyboardEvent, isMac: boolean) => {
  switch (modifier) {
    case "mod":
      return isMac ? event.metaKey : event.ctrlKey
    case "ctrl":
      return event.ctrlKey
    case "alt":
      return event.altKey
    case "shift":
      return event.shiftKey
    default:
      return false
  }
}

const matches = (event: KeyboardEvent, { modifiers, key }: ParsedShortcut, isMac: boolean) => {
  if (!isKey(event, key)) return false
  const wanted = {
    meta: modifiers.includes("mod") && isMac,
    ctrl: modifiers.includes("ctrl") || (modifiers.includes("mod") && !isMac),
    alt: modifiers.includes("alt"),
    shift: modifiers.includes("shift")
  }
  return (
    event.metaKey === wanted.meta &&
    event.ctrlKey === wanted.ctrl &&
    event.altKey === wanted.alt &&
    event.shiftKey === wanted.shift
  )
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT")

function Keycap({ label, pressed }: { label: string; pressed: boolean }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1 font-medium font-sans text-[11px] leading-none",
        "border bg-background text-muted-foreground",
        // 键帽比底座高 2px，按下时下沉到底座：只平移并缩短阴影，不缩放
        "shadow-[0_2px_0_0_var(--border)]",
        "transition-[translate,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
        "group-active/command:translate-y-0.5 group-active/command:shadow-none group-active/command:duration-75",
        pressed && "translate-y-0.5 shadow-none duration-75"
      )}
      data-pressed={pressed || undefined}
    >
      {label}
    </kbd>
  )
}

export function CommandButton({
  className,
  children,
  shortcut = "mod+k",
  global = true,
  ...props
}: CommandButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [isMac, setIsMac] = useState(true)
  const [platformKnown, setPlatformKnown] = useState(false)
  const [held, setHeld] = useState<{ modifiers: Modifier[]; key: boolean }>({
    modifiers: [],
    key: false
  })
  const parsed = parseShortcut(shortcut)
  const parsedRef = useRef(parsed)
  parsedRef.current = parsed

  useEffect(() => {
    const platform =
      (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
        ?.platform ?? navigator.platform
    setIsMac(APPLE_PLATFORM.test(platform))
    setPlatformKnown(true)
  }, [])

  useEffect(() => {
    if (!global) return
    const sync = (event: KeyboardEvent, isDown: boolean) => {
      const { modifiers, key } = parsedRef.current
      const next = {
        modifiers: modifiers.filter((m) => isModifierDown(m, event, isMac)),
        key: isDown && isKey(event, key)
      }
      // 页面上每次按键都会到这里，只在键帽状态变化时重渲染
      setHeld((current) =>
        current.key === next.key && current.modifiers.join() === next.modifiers.join()
          ? current
          : next
      )
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const current = parsedRef.current
      const needsModifier = current.modifiers.some((m) => m !== "shift")
      if (!needsModifier && isTyping(event.target)) return
      sync(event, true)
      if (!event.repeat && matches(event, current, isMac) && !buttonRef.current?.disabled) {
        event.preventDefault()
        buttonRef.current?.click()
      }
    }
    const handleKeyUp = (event: KeyboardEvent) => sync(event, false)
    const release = () =>
      setHeld((current) =>
        current.key || current.modifiers.length > 0 ? { modifiers: [], key: false } : current
      )

    window.addEventListener("keydown", handleKeyDown)
    window.addEventListener("keyup", handleKeyUp)
    window.addEventListener("blur", release)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("keyup", handleKeyUp)
      window.removeEventListener("blur", release)
    }
  }, [global, isMac])

  const labels = isMac ? MAC_LABELS : PC_LABELS
  const keyshortcuts = [
    ...parsed.modifiers.map((m) => ARIA_KEYS[m][isMac ? 0 : 1]),
    ariaKey(parsed.key)
  ].join("+")

  return (
    <button
      aria-keyshortcuts={keyshortcuts}
      className={cn(
        "group/command inline-flex h-8 cursor-pointer items-center gap-2.5 rounded-lg border bg-background py-1 pr-1.5 pl-3 text-muted-foreground text-sm",
        "transition-[background-color,border-color,color] duration-150 ease-out",
        "hover:bg-muted hover:text-foreground active:bg-muted",
        "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/50",
        "disabled:pointer-events-none disabled:opacity-50",
        className
      )}
      ref={buttonRef}
      type="button"
      {...props}
    >
      {children}
      <span
        aria-hidden="true"
        className={cn(
          "flex items-center gap-1 pb-0.5 transition-opacity duration-150 ease-out",
          !platformKnown && "opacity-0"
        )}
      >
        {parsed.modifiers.map((modifier) => (
          <Keycap
            key={modifier}
            label={labels[modifier]}
            pressed={held.modifiers.includes(modifier)}
          />
        ))}
        <Keycap label={keyLabel(parsed.key)} pressed={held.key} />
      </span>
    </button>
  )
}
