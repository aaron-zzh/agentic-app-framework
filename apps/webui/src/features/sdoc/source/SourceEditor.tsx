/**
 * 「源码」视图：以 JSON 文本查看与修改文档源码（DSL）：内容层；有视图层的文档为 { content, layouts }。
 * 画板对有内容层或视图层的文档都提供该视图。
 * 保存前解析 JSON，经 saveSdocVersion 保存为新版本（来源 SOURCE）；导航、应用结构、模块等定义保存后其定义查询随之重取。
 * 内置文档只读：不能编辑，提示先「创建副本」；垃圾箱中的文档只读，提示恢复后再改。保存冲突时由保存 hook 提示刷新。
 * 结构化编辑器与 Magic 文本语法接入后替换为对应编辑器。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { docSource, type SdocDocSummary } from "../data/fixtures"
import { useSaveSdocDocSource } from "../data/queries"

function format(content: unknown): string {
  return JSON.stringify(content ?? null, null, 2)
}

/** 编辑区：以文档内容为初值，文档或其内容变化时由调用方换 key 重建 */
function SourceText({ doc }: { doc: SdocDocSummary }) {
  const initial = format(docSource(doc))
  const [text, setText] = useState(initial)
  const [parseError, setParseError] = useState<string | null>(null)
  const save = useSaveSdocDocSource()
  // 内置文档与垃圾箱中的文档只读
  const readOnly = Boolean(doc.builtin) || Boolean(doc.trashed)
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
        readOnly={readOnly}
        spellCheck={false}
        aria-label={`${doc.title} 的源码`}
        className="min-h-0 flex-1 resize-none font-mono text-xs leading-relaxed"
      />
      <div className="flex shrink-0 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-xs">
          {readOnly ? (
            <span className="text-muted-foreground">
              {doc.trashed
                ? "文档在垃圾箱中，恢复后才能修改"
                : "内置文档只读；要修改请在画板菜单中「创建副本」"}
            </span>
          ) : error ? (
            <span className="text-destructive">{error}</span>
          ) : (
            <span className="text-muted-foreground">
              {dirty ? "有未保存的修改" : "保存后生成新版本"}
            </span>
          )}
        </span>
        {!readOnly && (
          <>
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
          </>
        )}
      </div>
    </div>
  )
}

export function SourceEditor({ doc }: { doc: SdocDocSummary }) {
  return <SourceText key={`${doc.uid}:${doc.updatedAt}`} doc={doc} />
}
