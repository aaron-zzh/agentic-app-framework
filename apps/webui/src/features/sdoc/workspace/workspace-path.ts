/**
 * 工作区地址：/sdoc 为工作区，/sdoc/{短码} 为工作区并在焦点画板打开该文档。
 * /sdoc 下的其他页面（如「我的」/sdoc/me、落地页 /sdoc/home）不是文档地址，新增这类页面时登记到 NON_DOC_SEGMENTS。
 *
 * @author AaronZZH & Kiro
 */

export const WORKSPACE_PATH = "/sdoc"

/** /sdoc 下不是文档短码的路径段 */
const NON_DOC_SEGMENTS = new Set(["me", "home"])

/** 文档在工作区的地址 */
export function docPath(shortCode: string): string {
  return `${WORKSPACE_PATH}/${encodeURIComponent(shortCode)}`
}

/** 是否工作区页面：/sdoc 或 /sdoc/{短码} */
export function isWorkspacePath(pathname: string): boolean {
  return pathname === WORKSPACE_PATH || shortCodeOf(pathname) !== null
}

/** 地址中的文档短码；/sdoc 或不是工作区地址时为 null */
export function shortCodeOf(pathname: string): string | null {
  const segment = /^\/sdoc\/([^/]+)$/.exec(pathname)?.[1]
  if (segment === undefined || NON_DOC_SEGMENTS.has(segment)) return null
  return decodeURIComponent(segment)
}
