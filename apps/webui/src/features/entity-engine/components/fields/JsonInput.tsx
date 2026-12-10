/**
 * JSON 输入字段组件——Monaco 编辑器 + 格式化 + 实时语法校验
 *
 * 字段声明 `importFile` 时显示"从文件导入"：浏览器端读取本地 JSON 文件，格式化后填入编辑器，
 * 随表单保存走同一套校验，不上传文件、不调用后端。
 *
 * @example
 * {"type":"json","name":"sceneConfig","label":"3D 场景配置","importFile":{"accept":".json"}}
 *
 * @author AaronZZH & Kiro
 */

"use client"

import Editor, { type OnMount } from "@monaco-editor/react"
import { AlignLeft, FileUp } from "lucide-react"
import { useTheme } from "next-themes"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import "@/lib/monaco/configure-monaco"
import { cn } from "@/lib/utils"

import { formatJsonFieldText, isValidJsonText, toJsonFieldValue } from "../../lib/json-field-value"
import type { FieldProps } from "../../types"

type MonacoEditor = Parameters<OnMount>[0]

const DEFAULT_IMPORT_ACCEPT = ".json,application/json"
/** 导入文件大小上限，避免误选大文件卡住编辑器 */
const MAX_IMPORT_BYTES = 1024 * 1024
/** 编辑器缺省高度（像素），字段可用 height 覆盖 */
const DEFAULT_EDITOR_HEIGHT = 240

export function JsonInput({ name, value, onChange, error, disabled, field }: FieldProps<unknown>) {
  const { resolvedTheme } = useTheme()
  const editorRef = useRef<MonacoEditor | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [text, setText] = useState(() => formatJsonFieldText(value))
  const [importError, setImportError] = useState<string | null>(null)
  const lastEmittedRef = useRef<unknown>(value)
  const importFile = field.type === "json" ? field.importFile : undefined
  const editorHeight =
    field.type === "json" ? (field.height ?? DEFAULT_EDITOR_HEIGHT) : DEFAULT_EDITOR_HEIGHT
  // 回写形态：字段声明 valueType 时每次按声明回写；否则首个非空值决定（字符串契约保持文本，对象/数组契约回写解析值）
  const declaredValueType = field.type === "json" ? field.valueType : undefined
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
    setImportError(null)
    const keepString = declaredValueType
      ? declaredValueType === "string"
      : (keepStringRef.current ?? true)
    const nextValue = toJsonFieldValue(normalized, keepString)
    lastEmittedRef.current = nextValue
    onChange(nextValue)
  }

  /** 读取所选文件：合法 JSON 格式化后替换编辑器内容；非法或过大时只提示，不改动当前内容。 */
  const handleImport = async (file: File | undefined) => {
    if (!file) return
    if (file.size > MAX_IMPORT_BYTES) {
      setImportError("导入文件不能超过 1 MB")
      return
    }
    let content: string
    try {
      content = await file.text()
    } catch {
      setImportError("无法读取所选文件")
      return
    }
    if (!isValidJsonText(content) || content.trim() === "") {
      setImportError(`${file.name} 不是有效的 JSON`)
      return
    }
    handleChange(JSON.stringify(JSON.parse(content), null, 2))
  }

  const syntaxError = isValidJsonText(text) ? null : "JSON 格式无效"
  const message = error ?? importError ?? syntaxError

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        {field.label && <Label htmlFor={name}>{field.label}</Label>}
        {!disabled && (
          <div className="flex items-center gap-1">
            {importFile ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={importFile.accept ?? DEFAULT_IMPORT_ACCEPT}
                  className="hidden"
                  aria-label={`为${field.label ?? name}选择 JSON 文件`}
                  onChange={(event) => {
                    const input = event.currentTarget
                    void handleImport(input.files?.[0]).finally(() => {
                      // 清空选择，允许再次导入同一文件
                      input.value = ""
                    })
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileUp data-icon="inline-start" />
                  从文件导入
                </Button>
              </>
            ) : null}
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
          </div>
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
          height={editorHeight}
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
