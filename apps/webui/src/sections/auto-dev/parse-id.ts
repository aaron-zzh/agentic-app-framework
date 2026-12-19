/**
 * 解析路由里的数字 ID，不合法时按 404 处理
 * @author AaronZZH & Kiro
 */

import { notFound } from "next/navigation"

export function parseId(value: string): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) {
    notFound()
  }
  return id
}
