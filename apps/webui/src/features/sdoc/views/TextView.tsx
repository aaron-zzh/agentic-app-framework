/**
 * 纯文本视图（视图种类 text，自动投影视图）：任何文档都可用纯文本查看。
 * - 头部：标题、短码、摘要（不显示种类与类型，文件夹与普通文档对用户不作区分）；被其他文档包含时显示「所属」，点击回到上一层；
 * - 包含的子文档：编号列表，每行是标题与摘要（只读子文档摘要），点击在当前画板打开（仍是纯文本视图，可逐层进入）；
 *   子文档不存在或无权读取时显示「文档不存在或无权读取」占位，不可点击；
 * - 内容层与视图层：转成缩进的「键：值」纯文本，不渲染组件。
 * 只读；改内容到源码视图。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ScrollArea } from "@/components/ui/scroll-area"
import { useSdocDocSummary, useSdocParents } from "../data/queries"
import type { ViewRenderProps } from "../runtime/view-registry"
import { useOpenDoc } from "../workspace/use-open-doc"

const INDENT = "  "

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function scalarText(value: unknown): string {
  if (value === null || value === undefined) return "—"
  if (typeof value === "string") return value === "" ? "（空）" : value
  return String(value)
}

/** 任意值 → 缩进的纯文本行：对象为「键：值」，数组为「- 项」，标量直接写出 */
export function toTextLines(value: unknown, depth = 0): string[] {
  const pad = INDENT.repeat(depth)
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${pad}（无）`]
    if (value.every((item) => !isPlainObject(item) && !Array.isArray(item))) {
      return [`${pad}${value.map(scalarText).join("、")}`]
    }
    return value.flatMap((item) => {
      const lines = toTextLines(item, depth + 1)
      const first = lines[0]?.slice((depth + 1) * INDENT.length) ?? ""
      return [`${pad}- ${first}`, ...lines.slice(1)]
    })
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value)
    if (entries.length === 0) return [`${pad}（无）`]
    return entries.flatMap(([key, item]) =>
      isPlainObject(item) || (Array.isArray(item) && item.some((child) => isPlainObject(child)))
        ? [`${pad}${key}：`, ...toTextLines(item, depth + 1)]
        : [`${pad}${key}：${Array.isArray(item) ? toTextLines(item, 0)[0] : scalarText(item)}`]
    )
  }
  return [`${pad}${scalarText(value)}`]
}

/** 子文档摘要读到为 null（不存在或无权读取）时的占位；uid 留在 title 提示里供排查 */
const MISSING_CHILD = "文档不存在或无权读取"

function ChildLine({ uid, index }: { uid: string; index: number }) {
  const { data: child } = useSdocDocSummary(uid)
  const openDoc = useOpenDoc()
  if (child === null) {
    return (
      <li className="text-muted-foreground" title={uid}>
        {index + 1}. {MISSING_CHILD}
      </li>
    )
  }
  return (
    <li>
      <button
        type="button"
        onClick={() => openDoc(uid)}
        className="w-full text-left hover:text-primary hover:underline"
      >
        {index + 1}. {child?.title ?? uid}
        {child?.summary && <span className="text-muted-foreground"> — {child.summary}</span>}
      </button>
    </li>
  )
}

export function TextView({ doc }: ViewRenderProps) {
  const { data: parents = [] } = useSdocParents(doc.uid)
  const openDoc = useOpenDoc()
  const contentLines = doc.content === undefined ? [] : toTextLines(doc.content)
  const layoutLines = doc.layouts === undefined ? [] : toTextLines(doc.layouts)

  return (
    <ScrollArea className="h-full">
      <div className="space-y-4 whitespace-pre-wrap break-words p-4 font-mono text-sm leading-relaxed">
        <div>
          <div className="font-semibold text-base">{doc.title}</div>
          <div className="text-muted-foreground">{doc.shortCode}</div>
          <div>{doc.summary}</div>
          {parents.length > 0 && (
            <div className="text-muted-foreground">
              所属：
              {parents.map((parent, index) => (
                <span key={parent.uid}>
                  {index > 0 && "、"}
                  <button
                    type="button"
                    onClick={() => openDoc(parent.uid)}
                    className="text-primary hover:underline"
                  >
                    {parent.title}
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {doc.contains && doc.contains.length > 0 && (
          <section>
            <div className="text-muted-foreground">包含 {doc.contains.length} 份文档：</div>
            <ol>
              {doc.contains.map((uid, index) => (
                <ChildLine key={uid} uid={uid} index={index} />
              ))}
            </ol>
          </section>
        )}

        {contentLines.length > 0 && (
          <section>
            <div className="text-muted-foreground">内容：</div>
            <div>{contentLines.join("\n")}</div>
          </section>
        )}

        {layoutLines.length > 0 && (
          <section>
            <div className="text-muted-foreground">视图层：</div>
            <div>{layoutLines.join("\n")}</div>
          </section>
        )}
      </div>
    </ScrollArea>
  )
}
