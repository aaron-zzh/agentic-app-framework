/**
 * 表单里多行文本与字符串数组的互转
 * @author AaronZZH & Kiro
 */

/** 按行拆成数组，去掉首尾空白和空行 */
export function splitLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

export function joinLines(lines: readonly string[]): string {
  return lines.join("\n")
}
