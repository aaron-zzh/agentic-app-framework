/**
 * JSON 字段值转换——在表单值与编辑器文本之间互转
 * @author AaronZZH & Kiro
 *
 * 后端 JSON 字段有两种契约：一类以 JSON 字符串收发（如文件存储配置），一类以对象/数组收发。
 * 表单按初始值的形态回写：字符串（含空值）回写文本，对象/数组回写解析后的值。
 *
 * ```ts
 * const text = formatJsonFieldText(record.config)
 * const next = toJsonFieldValue(text, typeof record.config === "string")
 * ```
 */

/** 将表单值格式化为编辑器文本。 */
export function formatJsonFieldText(value: unknown): string {
  if (value === undefined || value === null) return ""
  if (typeof value === "string") return value
  return JSON.stringify(value, null, 2)
}

/** 判断文本是否为合法 JSON；空文本视为合法（由必填校验处理）。 */
export function isValidJsonText(text: string): boolean {
  if (text.trim() === "") return true
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

/**
 * 将编辑器文本转换为表单值。
 *
 * 文本非法时原样返回字符串，交由表单校验提示；`keepString` 为 true 时始终回写文本。
 */
export function toJsonFieldValue(text: string, keepString: boolean): unknown {
  if (keepString || text.trim() === "") return text
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}
