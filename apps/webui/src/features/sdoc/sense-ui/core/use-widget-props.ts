/**
 * 组件树中的组件按自己的 zod 属性 schema 校验节点属性：合法时返回解析后的属性（已补默认值），
 * 不合法时返回 null，并经宿主的 report 记一条诊断。组件实现与定义文档用同一份 schema。
 *
 * @example
 * const parsed = useWidgetProps("sense.card", cardPropsSchema, props)
 * if (!parsed) return null
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect } from "react"
import type { z } from "zod"
import { useSenseUi } from "./provider"
import { issueText } from "./schema"

export function useWidgetProps<S extends z.ZodType>(
  widgetKey: string,
  schema: S,
  props: Record<string, unknown>
): z.output<S> | null {
  const { report } = useSenseUi()
  const parsed = schema.safeParse(props)
  const issue = parsed.success ? "" : issueText(parsed.error)

  useEffect(() => {
    if (issue) report("组件", `${widgetKey} 属性不合法：${issue}`)
  }, [report, widgetKey, issue])

  return parsed.success ? parsed.data : null
}
