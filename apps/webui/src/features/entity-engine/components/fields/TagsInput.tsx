/**
 * 标签输入字段组件——值为字符串数组
 *
 * 回车或逗号把输入框内容添加为标签，退格在输入框为空时删除最后一个，点 × 删除指定标签。
 * 标签去掉首尾空白后去重；超出 maxItems / maxLength 时不添加并提示。
 *
 * @example
 * {"type":"tags","name":"tags","label":"标签","maxItems":20,"maxLength":30}
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { X } from "lucide-react"
import { type KeyboardEvent, useState } from "react"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

import type { FieldProps } from "../../types"

/** 把表单值规整为字符串数组；非数组（如 null）视为空。 */
function toTags(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : []
}

export function TagsInput({ name, value, onChange, error, disabled, field }: FieldProps<unknown>) {
  const tags = toTags(value)
  const [draft, setDraft] = useState("")
  const [hint, setHint] = useState<string | null>(null)
  const maxItems = field.type === "tags" ? field.maxItems : undefined
  const maxLength = field.type === "tags" ? field.maxLength : undefined

  const commit = () => {
    const tag = draft.trim()
    if (!tag) return
    if (tags.includes(tag)) {
      setDraft("")
      return
    }
    if (maxLength !== undefined && tag.length > maxLength) {
      setHint(`单个标签不能超过 ${maxLength} 个字`)
      return
    }
    if (maxItems !== undefined && tags.length >= maxItems) {
      setHint(`最多 ${maxItems} 个标签`)
      return
    }
    onChange([...tags, tag])
    setDraft("")
    setHint(null)
  }

  const remove = (tag: string) => {
    onChange(tags.filter((item) => item !== tag))
    setHint(null)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // 输入法组字过程中的回车用于选字，不提交
    if (event.nativeEvent.isComposing) return
    if (event.key === "Enter" || event.key === "," || event.key === "，") {
      event.preventDefault()
      commit()
      return
    }
    if (event.key === "Backspace" && draft === "" && tags.length > 0) {
      remove(tags[tags.length - 1])
    }
  }

  const message = error ?? hint

  return (
    <div className="flex flex-col gap-1.5">
      {field.label && <Label htmlFor={name}>{field.label}</Label>}
      <div
        className={cn(
          "flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm",
          message ? "border-destructive" : "border-input",
          disabled && "opacity-70"
        )}
      >
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-secondary-foreground text-xs"
          >
            {tag}
            {!disabled && (
              <button
                type="button"
                aria-label={`删除标签 ${tag}`}
                className="rounded-full text-muted-foreground hover:text-foreground"
                onClick={() => remove(tag)}
              >
                <X className="size-3" />
              </button>
            )}
          </span>
        ))}
        {!disabled && (
          <input
            id={name}
            name={name}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              setHint(null)
            }}
            onKeyDown={handleKeyDown}
            onBlur={commit}
            placeholder={tags.length === 0 ? (field.placeholder ?? "输入后按回车添加") : undefined}
            aria-invalid={!!message}
            className="min-w-24 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
          />
        )}
      </div>
      {field.description && !message && (
        <p className="text-muted-foreground text-xs">{field.description}</p>
      )}
      {message && <p className="text-destructive text-xs">{message}</p>}
    </div>
  )
}
