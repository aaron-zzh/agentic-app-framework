/**
 * 统一 diff 的只读展示：按文件折叠，增删行着色
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronRight } from "lucide-react"
import { useMemo } from "react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { cn } from "@/lib/utils/cn"

/** 单个文件最多渲染的行数，超出的部分提示后省略 */
const MAX_LINES_PER_FILE = 1500

/** 文件数不超过这个值时默认展开 */
const AUTO_OPEN_FILES = 3

type LineKind = "add" | "del" | "ctx" | "hunk"

interface DiffLine {
  kind: LineKind
  text: string
}

interface DiffFile {
  path: string
  added: number
  removed: number
  lines: DiffLine[]
}

const LINE_CLASS: Record<LineKind, string> = {
  add: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  del: "bg-red-500/10 text-red-700 dark:text-red-400",
  ctx: "",
  hunk: "bg-blue-500/10 text-blue-700 dark:text-blue-400"
}

/** 解析统一 diff。文件头（index、---、+++）不展示，只取路径和变更行 */
function parseDiff(diff: string): DiffFile[] {
  const files: DiffFile[] = []
  let current: DiffFile | null = null
  let inHunk = false
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      const path = line.split(" b/").pop() ?? line
      current = { path, added: 0, removed: 0, lines: [] }
      files.push(current)
      inHunk = false
    } else if (current === null) {
    } else if (line.startsWith("@@")) {
      inHunk = true
      current.lines.push({ kind: "hunk", text: line })
    } else if (inHunk) {
      if (line.startsWith("+")) {
        current.added += 1
        current.lines.push({ kind: "add", text: line })
      } else if (line.startsWith("-")) {
        current.removed += 1
        current.lines.push({ kind: "del", text: line })
      } else {
        current.lines.push({ kind: "ctx", text: line })
      }
    }
  }
  return files
}

interface AgentDiffProps {
  diff: string
}

export function AgentDiff({ diff }: AgentDiffProps) {
  const files = useMemo(() => parseDiff(diff), [diff])
  if (files.length === 0) {
    return <p className="text-muted-foreground text-sm">没有改动</p>
  }
  return (
    <ul className="space-y-2">
      {files.map((file) => (
        <li key={file.path}>
          <Collapsible defaultOpen={files.length <= AUTO_OPEN_FILES} className="rounded-xl border">
            <CollapsibleTrigger className="group flex w-full items-center gap-2 px-3 py-2 text-left text-sm">
              <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]:rotate-90" />
              <span className="min-w-0 flex-1 break-all">{file.path}</span>
              <span className="shrink-0 text-emerald-600 text-xs">+{file.added}</span>
              <span className="shrink-0 text-red-600 text-xs">-{file.removed}</span>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="overflow-x-auto border-t font-mono text-xs">
                {file.lines.slice(0, MAX_LINES_PER_FILE).map((line, index) => (
                  // 行没有稳定标识，且列表只读不重排，用序号作 key
                  <div key={index} className={cn("whitespace-pre px-3", LINE_CLASS[line.kind])}>
                    {line.text || " "}
                  </div>
                ))}
                {file.lines.length > MAX_LINES_PER_FILE ? (
                  <div className="px-3 py-1 text-muted-foreground">
                    …已省略 {file.lines.length - MAX_LINES_PER_FILE} 行
                  </div>
                ) : null}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </li>
      ))}
    </ul>
  )
}
