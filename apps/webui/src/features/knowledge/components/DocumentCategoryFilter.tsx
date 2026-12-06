/**
 * 知识库文档类别筛选（AAF-131 #13104）：全部 / 文档 / 3D 资产，选中值转换为列表接口的 fileCategory。
 *
 * @example
 * const [category, setCategory] = useState<DocumentCategory>("ALL")
 * <DocumentCategoryFilter value={category} onChange={setCategory} />
 * useKnowledgeDocuments(id, toDocumentListParams(category))
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { KnowledgeDocumentListParams } from "@/lib/api/rest/knowledge/knowledge"
import type { KnowledgeDocumentFileCategory } from "@/lib/types/knowledge"

export type DocumentCategory = "ALL" | KnowledgeDocumentFileCategory

const OPTIONS: { value: DocumentCategory; label: string }[] = [
  { value: "ALL", label: "全部" },
  { value: "DOCUMENT", label: "文档" },
  { value: "MODEL_3D", label: "3D 资产" }
]

function isDocumentCategory(value: string): value is DocumentCategory {
  return OPTIONS.some((option) => option.value === value)
}

/** 类别 → 列表查询参数；全部不传 fileCategory。 */
export function toDocumentListParams(category: DocumentCategory): KnowledgeDocumentListParams {
  return category === "ALL" ? {} : { fileCategory: category }
}

interface DocumentCategoryFilterProps {
  value: DocumentCategory
  onChange: (value: DocumentCategory) => void
}

export function DocumentCategoryFilter({ value, onChange }: DocumentCategoryFilterProps) {
  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      spacing={0}
      aria-label="文档类别"
      value={[value]}
      onValueChange={(values: string[]) => {
        // 单选：再次点击当前项不取消选中
        const next = values.find((item) => item !== value)
        if (next && isDocumentCategory(next)) onChange(next)
      }}
    >
      {OPTIONS.map((option) => (
        <ToggleGroupItem key={option.value} value={option.value}>
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
