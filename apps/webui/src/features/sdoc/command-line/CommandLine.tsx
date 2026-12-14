/**
 * 命令行：一级组件，以嵌入方式浮在主区域左下角，无边框，只有一层淡底色，独立于工具箱。
 * 末尾的展开图标切换为多行输入：展开后横向铺满主区域（右侧让出助理按钮），Shift+Enter 换行。
 * 遵循 Magic 文本输入约定（/ ? @ # :），回车经命令总线投递到焦点画板，解析与执行待画板引擎接入。
 * 提示文字由应用结构文档注入。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Maximize2, Minimize2, Terminal } from "lucide-react"
import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"

export interface CommandLineProps {
  placeholder: string
}

/** 嵌入输入框：去掉边框、底色与聚焦描边 */
const EMBEDDED = "border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"

export function CommandLine({ placeholder }: CommandLineProps) {
  const inputId = useId()
  const [text, setText] = useState("")
  const [expanded, setExpanded] = useState(false)
  const { commands } = useSdocRuntime()

  const submit = () => {
    const value = text.trim()
    if (!value) return
    commands.dispatch({ target: { kind: "focused" }, type: "magic.input", payload: { text: value } })
    setText("")
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return
    // 展开时 Shift+Enter 换行
    if (expanded && e.shiftKey) return
    e.preventDefault()
    submit()
  }

  const toggleLabel = expanded ? "收起命令行" : "展开命令行"

  return (
    <div
      className={cn(
        "pointer-events-none absolute bottom-4 left-4 flex",
        // 展开时右侧让出助理按钮（48px + 间距）
        expanded && "right-20"
      )}
    >
      <div
        className={cn(
          "pointer-events-auto flex gap-1 rounded-xl bg-muted/50 px-2 py-1 backdrop-blur-sm",
          expanded ? "w-full items-start" : "items-center"
        )}
      >
        <label htmlFor={inputId} className="sr-only">
          命令行
        </label>
        <Terminal
          className={cn("size-4 shrink-0 text-muted-foreground", expanded && "mt-2.5")}
        />
        {expanded ? (
          <Textarea
            id={inputId}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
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
                onClick={() => setExpanded((value) => !value)}
                className="shrink-0 text-muted-foreground"
              />
            }
          >
            {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </TooltipTrigger>
          <TooltipContent>{toggleLabel}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
