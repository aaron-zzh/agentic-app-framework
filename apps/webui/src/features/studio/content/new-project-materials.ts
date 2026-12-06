/**
 * 新建项目的资料来源纯函数：自动补全触发 key、防抖 key、提交时补全决定、资料读取指令、名称派生、默认风格与资料文档组装。
 *
 * <p>资料来源统一为四类：已发布品牌版本（可选）、项目资料文档（references 传 documentVersionId，brief 传 documentId）、
 * 就地新建的资料、项目简介。任一存在即可驱动 AI 补全；都没有时只能人工填写。
 *
 * @example
 * const key = materialSourceKey({ blueprintId: 3, brandProfileVersionId: 9, documentVersionIds: [12], documentIds: [] })
 * const line = buildMaterialsInstructionLine({ documentVersionIds: [12], documentIds: [] })
 * @author AaronZZH & Kiro
 */

/** 项目名称由简介首行派生时的最大字符数。 */
export const DERIVED_PROJECT_NAME_MAX_LENGTH = 30

/** Assistant 规划模式没有蓝图规格时，参考资料的默认上限，与非 service_promo 蓝图一致。 */
export const DEFAULT_REFERENCE_MAX_COUNT = 20

/** Assistant 规划模式下参考资料的固定字段键。 */
export const ASSISTANT_REFERENCE_FIELD_KEY = "references"

export interface MaterialSources {
  brandProfileVersionId?: number
  /** 参考资料（EXTERNAL_REFERENCE）的精确版本 */
  documentVersionIds: number[]
  /** 项目文档（PROJECT_DOCUMENT，如 brief）的文档身份 */
  documentIds: number[]
}

/** 品牌或资料文档至少一个存在；不含项目简介。 */
export function hasStructuredMaterials(sources: MaterialSources): boolean {
  return (
    sources.brandProfileVersionId !== undefined ||
    sources.documentVersionIds.length > 0 ||
    sources.documentIds.length > 0
  )
}

/** 品牌、资料文档、非空项目简介任一存在。 */
export function hasAnyMaterialSource(
  sources: MaterialSources,
  description: string | undefined
): boolean {
  return hasStructuredMaterials(sources) || (description?.trim().length ?? 0) > 0
}

/**
 * 自动补全的组合 key：（模板 id, 品牌版本, 文档 id 集合）。文档 id 排序后拼接，选择顺序不影响 key；
 * 项目简介不进入 key，避免逐字触发。
 */
export function materialSourceKey(input: MaterialSources & { blueprintId: number }): string {
  const sortedIds = (ids: number[]) => [...ids].sort((left, right) => left - right).join(",")
  return [
    `bp=${input.blueprintId}`,
    `brand=${input.brandProfileVersionId ?? ""}`,
    `versions=${sortedIds(input.documentVersionIds)}`,
    `docs=${sortedIds(input.documentIds)}`
  ].join("|")
}

/** 任一资料变化后等待多久才触发一次自动补全（毫秒）。 */
export const AUTO_FILL_DEBOUNCE_MS = 1000

/** 字符串的 FNV-1a 32 位哈希（十六进制）；只用于去重判断，不用于安全场景。 */
export function hashText(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, "0")
}

/**
 * 自动补全的防抖 key：（模板 id, 品牌版本, 文档 id 集合, 项目简介内容 hash）。
 * 简介首尾空白不影响 key；没有任何资料来源时返回 null，表示不触发。
 *
 * @example
 * autoFillTriggerKey({ blueprintId: 3, documentVersionIds: [], documentIds: [], description: "春季新品" })
 */
export function autoFillTriggerKey(
  input: MaterialSources & { blueprintId: number; description: string | undefined }
): string | null {
  if (!hasAnyMaterialSource(input, input.description)) return null
  const description = input.description?.trim() ?? ""
  return `${materialSourceKey(input)}|desc=${description ? hashText(description) : ""}`
}

/** 提交时对自动补全的处理决定。 */
export type SubmitAutoFillDecision<K extends string> =
  | { kind: "submit" }
  | { kind: "wait" }
  | { kind: "autofill" }
  | { kind: "missing"; keys: K[] }

/**
 * 提交时必填项为空的处理：无资料来源时照常提交（交给服务端校验）；补全进行中则等待；
 * 有可由 AI 补全的必填项且当前资料尚未补全过则先补全；其余情况返回仍缺失的必填项。
 *
 * @example
 * decideSubmitAutoFill({ missingRequiredKeys: ["background"], fillableKeys: ["background"],
 *   hasAnySource: true, autoFillRunning: false, filledForCurrentSources: false }) // { kind: "autofill" }
 */
export function decideSubmitAutoFill<K extends string>(input: {
  missingRequiredKeys: K[]
  fillableKeys: K[]
  hasAnySource: boolean
  autoFillRunning: boolean
  /** 当前资料组合已补全过（或是补全后的续提交），不再重复补全。 */
  filledForCurrentSources: boolean
}): SubmitAutoFillDecision<K> {
  if (input.missingRequiredKeys.length === 0 || !input.hasAnySource) return { kind: "submit" }
  if (input.autoFillRunning) return { kind: "wait" }
  const fillable = input.missingRequiredKeys.some((key) => input.fillableKeys.includes(key))
  if (fillable && !input.filledForCurrentSources) return { kind: "autofill" }
  return { kind: "missing", keys: input.missingRequiredKeys }
}

/**
 * 补全指令中的资料读取行。有品牌或文档时要求在一次 read_content_materials 调用中读取全部资料；
 * 都没有时只依据项目简介，禁止虚构事实。
 */
export function buildMaterialsInstructionLine(sources: MaterialSources): string {
  if (!hasStructuredMaterials(sources)) {
    return "资料来源：未提供品牌资料与项目文档，只依据项目简介填写；不得虚构品牌、价格、数字、案例等事实，无法确定的信息保守表达或省略。"
  }
  const params = [
    sources.brandProfileVersionId !== undefined
      ? `brandProfileVersionId=${sources.brandProfileVersionId}`
      : null,
    sources.documentVersionIds.length > 0
      ? `documentVersionIds=[${sources.documentVersionIds.join(",")}]`
      : null,
    sources.documentIds.length > 0 ? `documentIds=[${sources.documentIds.join(",")}]` : null
  ].filter((param): param is string => param !== null)
  return `资料来源：先调用一次 read_content_materials（${params.join("，")}）读取品牌资料与项目文档正文后再填写；价格、数字、案例等事实只能摘录，读不到的字段省略。`
}

/** 取项目简介首个非空行并截取至多 30 个字符，作为项目名称的派生值；简介为空时返回空串。 */
export function deriveProjectNameFromDescription(description: string | undefined): string {
  const firstLine =
    description
      ?.split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? ""
  return Array.from(firstLine).slice(0, DERIVED_PROJECT_NAME_MAX_LENGTH).join("").trim()
}

/** 风格片段的最小形状；与片段库返回结构一致。 */
export interface StyleSnippetCandidate {
  id: number
  projectTypeCode?: string | null
  builtin: boolean
  builtinCode: string | null
}

/**
 * 当前项目类型可见的风格片段：保留不绑定类型（共享）或等于当前类型的片段；
 * 排序为同类型优先、内置优先、id 升序。
 *
 * @example
 * visibleStyleSnippets(snippets, "service_promo")
 */
export function visibleStyleSnippets<T extends StyleSnippetCandidate>(
  snippets: T[],
  projectTypeCode: string
): T[] {
  const rank = (snippet: T) =>
    (snippet.projectTypeCode && snippet.projectTypeCode === projectTypeCode ? 0 : 2) +
    (snippet.builtin ? 0 : 1)
  return snippets
    .filter((snippet) => !snippet.projectTypeCode || snippet.projectTypeCode === projectTypeCode)
    .toSorted((left, right) => rank(left) - rank(right) || left.id - right.id)
}

/** 无品牌规则时的默认风格：按风格下拉声明的内置编码匹配片段；未声明或未命中时返回 undefined（不使用风格）。 */
export function pickDefaultStyleSnippetId(
  snippets: StyleSnippetCandidate[],
  defaultBuiltinCode: string | undefined
): number | undefined {
  if (!defaultBuiltinCode) return undefined
  return snippets.find((snippet) => snippet.builtinCode === defaultBuiltinCode)?.id
}

export type CreatedDocumentSlot = "brief" | "references"

/**
 * 就地新建资料后放入哪个槽位：brief 可用时优先作为 brief（只需 documentId）；否则在 references 未满且拿到版本 id 时
 * 作为参考资料；都不满足时返回 null。
 */
export function resolveCreatedDocumentSlot(input: {
  briefAvailable: boolean
  referencesAvailable: boolean
  createdVersionId: number | null | undefined
}): CreatedDocumentSlot | null {
  if (input.briefAvailable) return "brief"
  if (input.referencesAvailable && typeof input.createdVersionId === "number") {
    return "references"
  }
  return null
}

export interface LauncherDocument {
  fieldKey: string
  documentId?: number
  documentVersionId?: number
}

/**
 * 组装表单 documents：references 按选择顺序给出 documentVersionId（超出上限截断），brief 给出 documentId。
 * referenceFieldKey 缺失时不提交参考资料；briefFieldKey 缺失时不提交 brief。
 */
export function buildLauncherDocuments(input: {
  referenceFieldKey?: string
  referenceMaxCount: number
  referenceVersionIds: number[]
  briefFieldKey?: string
  briefDocumentId?: number
}): LauncherDocument[] {
  const referenceFieldKey = input.referenceFieldKey
  const references: LauncherDocument[] = referenceFieldKey
    ? input.referenceVersionIds
        .slice(0, Math.max(0, input.referenceMaxCount))
        .map((versionId) => ({ fieldKey: referenceFieldKey, documentVersionId: versionId }))
    : []
  const brief: LauncherDocument[] =
    input.briefFieldKey && input.briefDocumentId !== undefined
      ? [{ fieldKey: input.briefFieldKey, documentId: input.briefDocumentId }]
      : []
  return [...brief, ...references]
}
