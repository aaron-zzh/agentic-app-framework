/**
 * 文档属性模块：显示焦点画板文档的属性，挂在属性区插槽；有包含关系时列出子文档，点击在焦点画板打开；
 * 文档有组件视图时附「展示检查」：绑定了数据的组件属性是否合适。
 * 焦点画板是演示时：编辑模式改为审核台（ReviewProperties：选中页时本页审核，否则课程设定与大纲；12-20 修订：所有演示，不以课程设定为前提），文档属性折叠在底部；
 * 浏览模式（AAF-145 12-20 修订）只显示当前页、播放信息与文档属性（PlaybackProperties）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Badge } from "@/components/ui/badge"
import type { SdocDocSummary } from "@/features/sdoc/data/fixtures"
import { useSdocDocSummary } from "@/features/sdoc/data/queries"
import { useFocusedEditing } from "@/features/sdoc/editing/use-focused-cut"
import { DisplayCheckPanel } from "@/features/sdoc/inspect/DisplayCheckPanel"
import { PlaybackProperties } from "@/features/sdoc/properties/PlaybackProperties"
import { ReviewProperties } from "@/features/sdoc/review/ReviewProperties"
import { useFocusedReview } from "@/features/sdoc/review/use-review-rows"
import { useFocusedDoc } from "@/features/sdoc/workspace/use-focused-doc"
import { useOpenDoc } from "@/features/sdoc/workspace/use-open-doc"

/** 子文档：按 uid 读摘要取标题，点击在焦点画板打开；摘要为 null（不存在或无权读取）时显示占位，uid 留在 title 提示里 */
function ChildDoc({ uid }: { uid: string }) {
  const { data: child } = useSdocDocSummary(uid)
  const openDoc = useOpenDoc()
  if (child === null) {
    return (
      <span className="block truncate text-right text-muted-foreground text-sm" title={uid}>
        文档不存在或无权读取
      </span>
    )
  }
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

/** 文档属性的各行；没有焦点文档时为提示 */
function DocPropertyRows({ doc }: { doc: SdocDocSummary | null }) {
  if (!doc) return <p className="text-muted-foreground text-sm">焦点画板未打开文档</p>
  return (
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
  )
}

export function CockpitProperties() {
  const { doc } = useFocusedDoc()
  // 焦点画板是演示：编辑模式下属性区为审核台（AAF-144 #14418，12-20 修订为所有演示），文档属性折叠在底部；
  // 浏览模式只显示预览相关信息与文档属性（AAF-145 12-20 修订）
  const review = useFocusedReview()
  const editing = useFocusedEditing(review)

  if (review) {
    const docProperties = (
      <>
        <div className="px-4 pb-4">
          <DocPropertyRows doc={review.doc} />
        </div>
        <DisplayCheckPanel doc={review.doc} />
      </>
    )
    if (!editing) return <PlaybackProperties data={review} docProperties={docProperties} />
    return <ReviewProperties data={review} docProperties={docProperties} />
  }

  return (
    <>
      <section className="border-b p-4">
        <h2 className="mb-2 font-medium text-sm">文档属性</h2>
        <DocPropertyRows doc={doc} />
      </section>
      {doc && <DisplayCheckPanel doc={doc} />}
    </>
  )
}
