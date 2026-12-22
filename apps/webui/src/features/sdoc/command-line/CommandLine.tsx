/**
 * 命令行：顶栏左侧的命令按钮（CommandButton，快捷键默认 Ctrl/⌘+K）打开居中的命令窗，输入框在窗口顶部。
 * 末尾的展开图标切换为多行输入，Shift+Enter 换行。
 * 遵循 Magic 文本输入约定（/ ? @ # :），回车经命令总线投递到焦点画板并关闭命令窗，解析与执行待画板引擎接入。
 * 输入提示：
 * - 行首输入 / 时在输入框下方列出命令面板（CommandPalette），按 / 后的文字模糊匹配命令名称，
 *   也匹配命令键、命令名与分组（不加粗），命中的字符加粗；命令取自工具箱条目（见 use-command-catalog）；
 *   只输入 / 时先列最近使用的 3 条，再按分组列全部命令，最后是输入语法，选中语法即换成该前缀；
 *   方向键选择，Enter 或 Tab 执行，执行后行尾闪过对勾再关闭命令窗；面板打开时 Esc 清空，否则关闭命令窗；
 * - 行首是 ? @ # : 时在输入框下方提示它的含义。
 * 粘贴截图等图片时，缩略图列在输入框上方（可移除、点开放大），只在本地预览不上传；回车时随 magic.input 指令交给焦点画板。
 * 输入框是组合框：焦点始终在输入框，面板的选中行经 aria-activedescendant 告知读屏。提示文字、按钮文字与快捷键由应用结构文档注入。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Maximize2, Minimize2, Terminal } from "lucide-react"
import { useEffect, useId, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { CommandButton } from "@/components/ui/command-button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { getSdocIcon } from "../runtime/icons"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { useGuideAnchor } from "../sense-ui/core/anchor"
import { toolboxCommand } from "../toolbox/Toolbox"
import { CommandPalette, type PaletteSection, paletteOptionId } from "./CommandPalette"
import { matchWithKeywords } from "./fuzzy-match"
import { PastedImages } from "./PastedImages"
import { type CommandEntry, useCommandCatalog } from "./use-command-catalog"
import { usePastedImages } from "./use-pasted-images"

export interface CommandLineProps {
  /** 输入框的提示文字 */
  placeholder: string
  /** 顶栏按钮上的文字 */
  label?: string
  /** 打开命令窗的快捷键（见 CommandButton） */
  shortcut?: string
}

/** 嵌入输入框：去掉边框、底色与聚焦描边 */
const EMBEDDED = "border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"

/** Magic 输入语法（见 docs/design/sdoc/interaction.md「输入语法」） */
const SYNTAX = [
  { prefix: "/", label: "命令", hint: "调用命令：切布局、开合区域、神笔等" },
  { prefix: "?", label: "提问", hint: "向助理提问，回答可加入文档" },
  { prefix: "@", label: "引用", hint: "引用用户、文档或智能体" },
  { prefix: "#", label: "标签", hint: "给焦点文档打标签" },
  { prefix: ":", label: "属性", hint: "设置焦点文档的属性" }
] as const

/** 最近使用保留的条数 */
const RECENT_LIMIT = 3
/** 执行后对勾停留的毫秒数 */
const DONE_HOLD = 400

type Option =
  | { key: string; kind: "command"; entry: CommandEntry; matches: number[]; score: number }
  | { key: string; kind: "syntax"; prefix: string; label: string; hint: string }

interface OptionSection {
  key: string
  label: string
  options: Option[]
}

function commandOption(entry: CommandEntry, key: string, matches: number[] = [], score = 0) {
  return { key, kind: "command" as const, entry, matches, score }
}

/** 按分组归类，保持分组第一次出现的顺序 */
function byGroup(options: Extract<Option, { kind: "command" }>[]): OptionSection[] {
  const groups = new Map<string, Option[]>()
  for (const option of options) {
    const list = groups.get(option.entry.group) ?? []
    list.push(option)
    groups.set(option.entry.group, list)
  }
  return [...groups].map(([label, list]) => ({ key: `group-${label}`, label, options: list }))
}

/** 当前输入对应的面板内容：只在行首是 / 且还没输入空白时弹出，否则为 null */
function sectionsFor(
  text: string,
  catalog: CommandEntry[],
  recent: string[]
): OptionSection[] | null {
  if (!text.startsWith("/") || /\s/.test(text)) return null
  const query = text.slice(1)

  if (!query) {
    const recentOptions = recent
      .map((key) => catalog.find((entry) => entry.key === key))
      .filter((entry): entry is CommandEntry => entry !== undefined)
      .map((entry) => commandOption(entry, `recent-${entry.key}`))
    const syntax: Option[] = SYNTAX.filter((item) => item.prefix !== "/").map((item) => ({
      key: `syntax-${item.prefix}`,
      kind: "syntax" as const,
      ...item
    }))
    return [
      ...(recentOptions.length > 0
        ? [{ key: "recent", label: "最近使用", options: recentOptions }]
        : []),
      ...byGroup(catalog.map((entry) => commandOption(entry, `command-${entry.key}`))),
      { key: "syntax", label: "输入语法", options: syntax }
    ]
  }

  // 命中名称的排前面；只命中命令键、命令名或分组的得分减半
  const hits = catalog.flatMap((entry) => {
    const hit = matchWithKeywords(entry.label, [entry.key, entry.command, entry.group], query)
    return hit ? [commandOption(entry, `command-${entry.key}`, hit.matches, hit.score)] : []
  })
  const best = (section: OptionSection) =>
    Math.max(...section.options.map((option) => (option.kind === "command" ? option.score : 0)))
  return byGroup(hits.sort((a, b) => b.score - a.score)).sort((a, b) => best(b) - best(a))
}

/** 行首是 ? @ # : 时的含义提示 */
function prefixHint(text: string): string | null {
  const item = SYNTAX.find((entry) => entry.prefix !== "/" && text.startsWith(entry.prefix))
  return item ? `${item.prefix} ${item.label}：${item.hint}` : null
}

/** 面板的行：命令显示图标与快捷输入，语法显示前缀与说明 */
function toPaletteSections(sections: OptionSection[]): PaletteSection[] {
  return sections.map((section) => ({
    key: section.key,
    label: section.label,
    rows: section.options.map((option) => {
      if (option.kind === "syntax") {
        return {
          key: option.key,
          label: option.label,
          description: option.hint,
          icon: <span className="font-mono">{option.prefix}</span>,
          matches: []
        }
      }
      const Icon = getSdocIcon(option.entry.icon)
      return {
        key: option.key,
        label: option.entry.label,
        icon: <Icon />,
        matches: option.matches,
        hint: `/${option.entry.key}`
      }
    })
  }))
}

export function CommandLine({ placeholder, label = "命令", shortcut = "mod+k" }: CommandLineProps) {
  const inputId = useId()
  const listId = useId()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [text, setText] = useState("")
  const [expanded, setExpanded] = useState(false)
  const [active, setActive] = useState<string>()
  const [done, setDone] = useState<string>()
  const [recent, setRecent] = useState<string[]>([])
  const doneTimer = useRef<number | undefined>(undefined)
  const { commands } = useSdocRuntime()
  const catalog = useCommandCatalog()
  const pasted = usePastedImages()
  const anchorRef = useGuideAnchor<HTMLSpanElement>("command-line")

  const sections = useMemo(() => sectionsFor(text, catalog, recent), [text, catalog, recent])
  const options = useMemo(() => (sections ?? []).flatMap((section) => section.options), [sections])
  const paletteSections = useMemo(() => toPaletteSections(sections ?? []), [sections])
  const open = sections !== null
  const activeOption = options.find((option) => option.key === active) ?? options[0]
  const hint = open ? null : prefixHint(text)

  useEffect(() => () => window.clearTimeout(doneTimer.current), [])

  const changeText = (next: string) => {
    setText(next)
    setActive(undefined)
  }

  const submit = () => {
    const input = text.trim()
    if (!input && pasted.images.length === 0) return
    commands.dispatch({
      target: { kind: "focused" },
      type: "magic.input",
      // 图片随指令交给画板，上传由接收方决定；这里只在本地预览
      payload: { text: input, images: pasted.images.map((image) => image.file) }
    })
    setText("")
    pasted.clear()
    setDialogOpen(false)
  }

  const choose = (option: Option) => {
    if (done) return
    if (option.kind === "syntax") {
      changeText(option.prefix)
      return
    }
    const { entry } = option
    commands.dispatch(toolboxCommand(entry))
    setRecent((keys) =>
      [entry.key, ...keys.filter((key) => key !== entry.key)].slice(0, RECENT_LIMIT)
    )
    // 行尾闪过对勾再收起面板
    setDone(option.key)
    doneTimer.current = window.setTimeout(() => {
      setDone(undefined)
      changeText("")
      setDialogOpen(false)
    }, DONE_HOLD)
  }

  const move = (step: number) => {
    if (options.length === 0 || !activeOption) return
    const index = options.indexOf(activeOption)
    setActive(options[(index + step + options.length) % options.length]?.key)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (open) {
      switch (e.key) {
        case "ArrowDown":
        case "ArrowUp":
          e.preventDefault()
          move(e.key === "ArrowDown" ? 1 : -1)
          return
        case "Enter":
        case "Tab":
          e.preventDefault()
          if (activeOption) choose(activeOption)
          return
        case "Escape":
          // 只清空输入，不关闭命令窗
          e.preventDefault()
          e.stopPropagation()
          changeText("")
          return
      }
      return
    }
    if (e.key !== "Enter") return
    // 展开时 Shift+Enter 换行
    if (expanded && e.shiftKey) return
    e.preventDefault()
    submit()
  }

  const toggleLabel = expanded ? "收起命令行" : "展开命令行"
  // 组合框属性：输入框与多行输入共用
  const combobox = {
    id: inputId,
    value: text,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      changeText(e.target.value),
    onKeyDown,
    onPaste: pasted.onPaste,
    placeholder,
    role: "combobox",
    autoComplete: "off",
    "aria-autocomplete": "list",
    "aria-expanded": open,
    "aria-controls": open ? listId : undefined,
    "aria-activedescendant":
      open && activeOption ? paletteOptionId(listId, activeOption.key) : undefined
  } as const

  return (
    <>
      <span ref={anchorRef} className="inline-flex">
        <CommandButton
          shortcut={shortcut}
          aria-label={`${label}（${placeholder}）`}
          onClick={() => setDialogOpen(true)}
        >
          <Terminal className="size-3.5" />
          {label}
        </CommandButton>
      </span>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent showCloseButton={false} className="gap-0 p-0 sm:max-w-xl">
          <DialogTitle className="sr-only">{label}</DialogTitle>
          <PastedImages images={pasted.images} onRemove={pasted.remove} />
          <div className={cn("flex gap-1 px-3 py-2", expanded ? "items-start" : "items-center")}>
            <label htmlFor={inputId} className="sr-only">
              命令行
            </label>
            <Terminal
              className={cn("size-4 shrink-0 text-muted-foreground", expanded && "mt-2.5")}
            />
            {expanded ? (
              <Textarea
                {...combobox}
                rows={4}
                autoFocus
                className={cn("min-h-24 flex-1 resize-none", EMBEDDED)}
              />
            ) : (
              <Input {...combobox} autoFocus className={cn("h-9 flex-1", EMBEDDED)} />
            )}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={toggleLabel}
                    aria-expanded={expanded}
                    aria-controls={inputId}
                    onClick={() => setExpanded((current) => !current)}
                    className="shrink-0 text-muted-foreground"
                  />
                }
              >
                {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              </TooltipTrigger>
              <TooltipContent>{toggleLabel}</TooltipContent>
            </Tooltip>
          </div>
          {open && (
            <CommandPalette
              id={listId}
              sections={paletteSections}
              activeKey={activeOption?.key}
              doneKey={done}
              query={text.slice(1)}
              onHover={setActive}
              onChoose={(key) => {
                const option = options.find((item) => item.key === key)
                if (option) choose(option)
              }}
            />
          )}
          {hint && <p className="border-t px-4 py-2 text-muted-foreground text-xs">{hint}</p>}
        </DialogContent>
      </Dialog>
    </>
  )
}
