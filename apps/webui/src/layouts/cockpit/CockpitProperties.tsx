/**
 * 文档属性模块：显示焦点画板文档的属性，挂在属性区插槽；有包含关系时列出子文档，点击在焦点画板打开；
 * 文档有组件视图时附「展示检查」：绑定了数据的组件属性是否合适。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Badge } from "@/components/ui/badge"
import { useSdocDoc } from "@/features/sdoc/data/queries"
import { DisplayCheckPanel } from "@/features/sdoc/inspect/DisplayCheckPanel"
import { useFocusedDoc } from "@/features/sdoc/workspace/use-focused-doc"
import { useOpenDoc } from "@/features/sdoc/workspace/use-open-doc"

/** 子文档：按 uid 读取标题，点击在焦点画板打开 */
function ChildDoc({ uid }: { uid: string }) {
  const { data: child } = useSdocDoc(uid)
  const openDoc = useOpenDoc()
  return (
    <button
      type="button"
      onClick={() => openDoc(uid)}
      className="block w-full truncate text-right text-primary text-sm hover:underline"
    >
      {child?.title ?? uid}
    </button>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  )
}

export function CockpitProperties() {
  const { doc } = useFocusedDoc()

  return (
    <>
      <section className="border-b p-4">
        <h2 className="mb-2 font-medium text-sm">文档属性</h2>
        {doc ? (
          <>
            <Row label="标题">{doc.title}</Row>
            <Row label="种类">{doc.typeName ?? doc.kind}</Row>
            <Row label="短码">
              <code className="text-xs">{doc.shortCode}</code>
            </Row>
            <Row label="更新">
              <time dateTime={doc.updatedAt}>{doc.updatedAt.slice(0, 16).replace("T", " ")}</time>
            </Row>
            <Row label="标签">
              <span className="flex flex-wrap justify-end gap-1">
                {doc.tags.length === 0
                  ? "—"
                  : doc.tags.map((tag) => (
                      <Badge key={tag} variant="secondary">
                        {tag}
                      </Badge>
                    ))}
              </span>
            </Row>
            {doc.contains && doc.contains.length > 0 && (
              <Row label="子文档">
                <span className="flex flex-col items-end gap-1">
                  {doc.contains.map((uid) => (
                    <ChildDoc key={uid} uid={uid} />
                  ))}
                </span>
              </Row>
            )}
          </>
        ) : (
          <p className="text-muted-foreground text-sm">焦点画板未打开文档</p>
        )}
      </section>
      {doc && <DisplayCheckPanel doc={doc} />}
    </>
  )
}
