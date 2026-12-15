/**
 * 命令行：一级组件，以嵌入方式浮在主区域左下角，无边框，只有一层淡底色，独立于工具箱。
 * 末尾的展开图标切换为多行输入：展开后横向铺满主区域（右侧让出助理按钮），Shift+Enter 换行。
 * 遵循 Magic 文本输入约定（/ ? @ # :），回车经命令总线投递到焦点画板，解析与执行待画板引擎接入。
 * 输入提示：
 * - 行首输入 / 时在上方弹出命令列表，按 / 后的文字筛选；命令取自工具箱条目（见 use-command-catalog），
 *   方向键选择，Enter 或 Tab 执行；只输入 / 时另列输入语法，选中即换成该前缀；
 * - 行首是 ? @ # : 时在上方提示它的含义。
 * 粘贴截图等图片时，缩略图列在输入框上方（可移除、点开放大），只在本地预览不上传；回车时随 magic.input 指令交给焦点画板。
 * 列表复用 components/ui/command（cmdk）：整条命令行包在 Command 里，方向键与 Enter 由 cmdk 处理，
 * 列表未弹出时按键不交给 cmdk。提示文字由应用结构文档注入。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Maximize2, Minimize2, Terminal } from "lucide-react"
import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
  CommandShortcut
} from "@/components/ui/command"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { getSdocIcon } from "../runtime/icons"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { toolboxCommand } from "../toolbox/Toolbox"
import { PastedImages } from "./PastedImages"
import { type CommandEntry, useCommandCatalog } from "./use-command-catalog"
import { usePastedImages } from "./use-pasted-images"

export interface CommandLineProps {
  placeholder: string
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

type Option =
  | { value: string; kind: "command"; entry: CommandEntry }
  | { value: string; kind: "syntax"; prefix: string; label: string; hint: string }

/** 当前输入对应的可选项：只在行首是 / 且还没输入空白时弹出 */
function optionsFor(text: string, catalog: CommandEntry[]): Option[] {
  if (!text.startsWith("/") || /\s/.test(text)) return []
  const query = text.slice(1).toLowerCase()
  const commands: Option[] = catalog
    .filter(
      (entry) =>
        !query ||
        entry.key.toLowerCase().includes(query) ||
        entry.label.toLowerCase().includes(query) ||
        entry.command.toLowerCase().includes(query)
    )
    .map((entry, index) => ({
      value: `command-${index}-${entry.key}`,
      kind: "command" as const,
      entry
    }))
  if (query) return commands
  const syntax: Option[] = SYNTAX.filter((item) => item.prefix !== "/").map((item) => ({
    value: `syntax-${item.prefix}`,
    kind: "syntax" as const,
    ...item
  }))
  return [...commands, ...syntax]
}

/** 行首是 ? @ # : 时的含义提示 */
function prefixHint(text: string): string | null {
  const item = SYNTAX.find((entry) => entry.prefix !== "/" && text.startsWith(entry.prefix))
  return item ? `${item.prefix} ${item.label}：${item.hint}` : null
}

export function CommandLine({ placeholder }: CommandLineProps) {
  const inputId = useId()
  const [text, setText] = useState("")
  const [expanded, setExpanded] = useState(false)
  const [active, setActive] = useState("")
  const { commands } = useSdocRuntime()
  const catalog = useCommandCatalog()
  const pasted = usePastedImages()

  const options = optionsFor(text, catalog)
  const open = options.length > 0
  const value = options.some((option) => option.value === active)
    ? active
    : (options[0]?.value ?? "")
  const hint = open ? null : prefixHint(text)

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
  }

  const choose = (option: Option) => {
    if (option.kind === "command") {
      commands.dispatch(toolboxCommand(option.entry))
      setText("")
    } else {
      setText(option.prefix)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Home、End 留给输入框移动光标，不交给 cmdk
    if (e.key === "Home" || e.key === "End") {
      e.stopPropagation()
      return
    }
    if (open) {
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        setText("")
      } else if (e.key === "Tab") {
        e.preventDefault()
        const option = options.find((item) => item.value === value)
        if (option) choose(option)
      }
      // 方向键与 Enter 冒泡给 cmdk：移动选中项、执行选中项
      return
    }
    // 列表未弹出：按键不交给 cmdk
    e.stopPropagation()
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return
    // 展开时 Shift+Enter 换行
    if (expanded && e.shiftKey) return
    e.preventDefault()
    submit()
  }

  const toggleLabel = expanded ? "收起命令行" : "展开命令行"
  const groups = [
    ...new Set(options.map((o) => (o.kind === "command" ? o.entry.group : "输入语法")))
  ]

  return (
    <div
      className={cn(
        "pointer-events-none absolute bottom-4 left-4 flex",
        // 展开时右侧让出助理按钮（48px + 间距）
        expanded && "right-20"
      )}
    >
      <Command
        shouldFilter={false}
        loop
        value={value}
        onValueChange={setActive}
        className={cn(
          "pointer-events-auto relative size-auto overflow-visible rounded-xl! bg-muted/50 px-2 py-1 text-foreground backdrop-blur-sm",
          expanded && "w-full"
        )}
      >
        {open && (
          <div className="absolute bottom-full left-0 mb-2 w-80 overflow-hidden rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg">
            <CommandList>
              {groups.map((group) => (
                <CommandGroup key={group} heading={group}>
                  {options
                    .filter((o) => (o.kind === "command" ? o.entry.group : "输入语法") === group)
                    .map((option) => {
                      if (option.kind === "syntax") {
                        return (
                          <CommandItem
                            key={option.value}
                            value={option.value}
                            onSelect={() => choose(option)}
                          >
                            <span className="w-4 text-center font-mono text-muted-foreground">
                              {option.prefix}
                            </span>
                            <span>{option.label}</span>
                            <span className="truncate text-muted-foreground text-xs">
                              {option.hint}
                            </span>
                          </CommandItem>
                        )
                      }
                      const Icon = getSdocIcon(option.entry.icon)
                      return (
                        <CommandItem
                          key={option.value}
                          value={option.value}
                          onSelect={() => choose(option)}
                        >
                          <Icon className="text-muted-foreground" />
                          <span>{option.entry.label}</span>
                          <CommandShortcut className="tracking-normal">
                            /{option.entry.key}
                          </CommandShortcut>
                        </CommandItem>
                      )
                    })}
                </CommandGroup>
              ))}
            </CommandList>
          </div>
        )}
        {hint && (
          <p className="absolute bottom-full left-0 mb-2 rounded-lg border bg-popover px-2.5 py-1.5 text-muted-foreground text-xs shadow-sm">
            {hint}
          </p>
        )}

        <PastedImages images={pasted.images} onRemove={pasted.remove} />
        <div className={cn("flex gap-1", expanded ? "w-full items-start" : "items-center")}>
          <label htmlFor={inputId} className="sr-only">
            命令行
          </label>
          <Terminal className={cn("size-4 shrink-0 text-muted-foreground", expanded && "mt-2.5")} />
          {expanded ? (
            <Textarea
              id={inputId}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={pasted.onPaste}
              placeholder={placeholder}
              rows={4}
              autoFocus
              className={cn("min-h-24 flex-1 resize-none", EMBEDDED)}
            />
          ) : (
            <Input
              id={inputId}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={pasted.onPaste}
              placeholder={placeholder}
              className={cn("h-8 w-96", EMBEDDED)}
            />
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
      </Command>
    </div>
  )
}
