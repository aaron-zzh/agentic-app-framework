/**
 * JSON 输入字段组件——Monaco 编辑器 + 格式化 + 实时语法校验
 * @author AaronZZH & Kiro
 */

"use client"

import Editor, { type OnMount } from "@monaco-editor/react"
import { AlignLeft } from "lucide-react"
import { useTheme } from "next-themes"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import "@/lib/monaco/configure-monaco"
import { cn } from "@/lib/utils"

import { formatJsonFieldText, isValidJsonText, toJsonFieldValue } from "../../lib/json-field-value"
import type { FieldProps } from "../../types"

type MonacoEditor = Parameters<OnMount>[0]

export function JsonInput({ name, value, onChange, error, disabled, field }: FieldProps<unknown>) {
  const { resolvedTheme } = useTheme()
  const editorRef = useRef<MonacoEditor | null>(null)
  const [text, setText] = useState(() => formatJsonFieldText(value))
  const lastEmittedRef = useRef<unknown>(value)
  // 首个非空值决定回写形态：字符串契约保持文本，对象/数组契约回写解析值
  const keepStringRef = useRef<boolean | null>(
    value === "" || value === undefined || value === null ? null : typeof value === "string"
  )

  useEffect(() => {
    if (value === lastEmittedRef.current) return
    lastEmittedRef.current = value
    if (keepStringRef.current === null && value !== "" && value !== undefined && value !== null) {
      keepStringRef.current = typeof value === "string"
    }
    setText(formatJsonFieldText(value))
  }, [value])

  const handleChange = (nextText: string | undefined) => {
    const normalized = nextText ?? ""
    setText(normalized)
    const nextValue = toJsonFieldValue(normalized, keepStringRef.current ?? true)
    lastEmittedRef.current = nextValue
    onChange(nextValue)
  }

  const syntaxError = isValidJsonText(text) ? null : "JSON 格式无效"
  const message = error ?? syntaxError

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        {field.label && <Label htmlFor={name}>{field.label}</Label>}
        {!disabled && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="格式化 JSON"
            title="格式化 JSON"
            disabled={syntaxError !== null || text.trim() === ""}
            onClick={() => editorRef.current?.getAction("editor.action.formatDocument")?.run()}
          >
            <AlignLeft />
          </Button>
        )}
      </div>
      <div
        id={name}
        className={cn(
          "overflow-hidden rounded-md border",
          message ? "border-destructive" : "border-input",
          disabled && "opacity-70"
        )}
      >
        <Editor
          height={240}
          language="json"
          theme={resolvedTheme === "dark" ? "vs-dark" : "vs"}
          value={text}
          onChange={handleChange}
          onMount={(editor) => {
            editorRef.current = editor
          }}
          options={{
            readOnly: disabled,
            minimap: { enabled: false },
            fontSize: 13,
            lineNumbers: "on",
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 2,
            wordWrap: "on",
            formatOnPaste: true
          }}
        />
      </div>
      {field.description && !message && (
        <p className="text-muted-foreground text-xs">{field.description}</p>
      )}
      {message && <p className="text-destructive text-xs">{message}</p>}
    </div>
  )
}
