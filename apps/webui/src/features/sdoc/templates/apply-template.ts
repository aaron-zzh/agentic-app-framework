/**
 * 套用模板新建文档（template.apply 在空文档上的前端原型，见 docs/design/sdoc/document-engine.md「模板即文档」）：
 * 复制模板的内容层与视图层，按模板元数据 creates 决定新文档的标题、种类、类型与视图，meta.template 记来源（派生）。
 * 内容层是单元树（有 units）时，单元 ID 全部换成新的 UUIDv7，视图层中对它们的引用同步改写，单元保留 slot；
 * 内容层是块时原样复制（块 ID 只在文档内唯一）。
 *
 * @author AaronZZH & Kiro
 */

import type { SdocDocSummary } from "../data/fixtures"
import { newShortCode, newUuidV7 } from "../data/imported-docs"

/** 模板能否套用：有 creates 且不是即将推出 */
export function canApplyTemplate(template: SdocDocSummary): boolean {
  return Boolean(template.meta?.creates) && !template.meta?.comingSoon
}

/** 单元 ID 映射：内容层为 { units: { id → unit } } 时为每个单元生成新 ID */
function unitIdMap(content: unknown): Map<string, string> {
  const units = (content as { units?: unknown } | undefined)?.units
  if (typeof units !== "object" || units === null) return new Map()
  return new Map(Object.keys(units).map((id) => [id, newUuidV7()]))
}

/** 深拷贝并改写：等于旧单元 ID 的字符串与对象键换成新 ID */
function remap(value: unknown, ids: Map<string, string>): unknown {
  if (typeof value === "string") return ids.get(value) ?? value
  if (Array.isArray(value)) return value.map((item) => remap(item, ids))
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [ids.get(key) ?? key, remap(item, ids)])
    )
  }
  return value
}

/** 由模板生成一份新文档（尚未保存）；模板不能套用时抛出 */
export function applyTemplate(template: SdocDocSummary): SdocDocSummary {
  const creates = template.meta?.creates
  if (!creates || template.meta?.comingSoon) throw new Error(`「${template.title}」还不能使用`)
  const ids = unitIdMap(template.content)
  return {
    uid: newUuidV7(),
    // 占位：新建时短码由后端生成，这里的不提交
    shortCode: newShortCode(() => false),
    title: creates.title,
    kind: creates.kind,
    typeName: creates.typeName,
    icon: creates.icon ?? template.icon,
    summary: `由模板「${template.title}」新建`,
    tags: [],
    updatedAt: new Date().toISOString(),
    views: creates.views,
    defaultView: creates.defaultView,
    content: remap(template.content, ids),
    layouts: template.layouts && (remap(template.layouts, ids) as Record<string, unknown>),
    meta: { template: template.uid }
  }
}
