/**
 * 「源码」视图：以 JSON 文本查看与修改文档源码（DSL）：内容层；有视图层的文档为 { content, layouts }。
 * 画板对有内容层或视图层的文档都提供该视图。
 * 保存前解析 JSON，并由文档解析器按业务类型校验形状；导航、应用结构、模块等座舱定义保存后立即生效。
 * 本地修改过的文档可恢复默认。结构化编辑器与 Magic 文本语法接入后替换为对应编辑器。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { docSource, type SdocDocSummary } from "../data/fixtures"
import { useResetSdocDocSource, useSaveSdocDocSource, useSdocDocModified } from "../data/queries"

function format(content: unknown): string {
  return JSON.stringify(content ?? null, null, 2)
}

/** 编辑区：以文档内容为初值，文档或其内容变化时由调用方换 key 重建 */
function SourceText({ doc }: { doc: SdocDocSummary }) {
  const initial = format(docSource(doc))
  const [text, setText] = useState(initial)
  const [parseError, setParseError] = useState<string | null>(null)
  const save = useSaveSdocDocSource()
  const reset = useResetSdocDocSource()
  const { data: modified = false } = useSdocDocModified(doc.uid)
  const dirty = text !== initial
  const error = parseError ?? (save.error instanceof Error ? save.error.message : null)

  const onSave = () => {
    let source: unknown
    try {
      source = JSON.parse(text)
    } catch (e) {
      setParseError(`JSON 格式有误：${e instanceof Error ? e.message : String(e)}`)
      return
    }
    setParseError(null)
    save.mutate({ uid: doc.uid, source })
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3">
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        aria-label={`${doc.title} 的源码`}
        className="min-h-0 flex-1 resize-none font-mono text-xs leading-relaxed"
      />
      <div className="flex shrink-0 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-xs">
          {error ? (
            <span className="text-destructive">{error}</span>
          ) : (
            <span className="text-muted-foreground">
              {modified ? "已本地修改" : "内置内容"}
              {dirty && " · 有未保存的修改"}
            </span>
          )}
        </span>
        {modified && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={reset.isPending}
            onClick={() => reset.mutate(doc.uid)}
          >
            恢复默认
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!dirty}
          onClick={() => {
            setText(initial)
            setParseError(null)
          }}
        >
          撤销修改
        </Button>
        <Button type="button" size="sm" disabled={!dirty || save.isPending} onClick={onSave}>
          保存
        </Button>
      </div>
    </div>
  )
}

export function SourceEditor({ doc }: { doc: SdocDocSummary }) {
  return <SourceText key={`${doc.uid}:${doc.updatedAt}`} doc={doc} />
}
