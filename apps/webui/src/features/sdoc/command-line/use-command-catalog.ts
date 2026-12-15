/**
 * 命令目录：命令行输入 / 时提示的命令。来源是应用结构文档中工具箱模块（sdoc.toolbox）的条目，
 * 与工具箱、环形菜单共用一份声明，命令行不另写命令清单。工具箱可挂在任意插槽或顶栏的 modules 里，这里逐层查找。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useMemo } from "react"
import { z } from "zod"
import { useAppStructure } from "../data/queries"
import { moduleNodeSchema } from "../runtime/content-schemas"
import type { ModuleNode } from "../runtime/structure"
import type { ToolboxItem } from "../toolbox/Toolbox"

/** 一条可从命令行调用的命令：工具箱条目加所在分组名 */
export interface CommandEntry extends ToolboxItem {
  group: string
}

const toolboxGroupSchema = z.object({
  label: z.string(),
  items: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      icon: z.string(),
      command: z.string(),
      payload: z.record(z.string(), z.unknown()).optional()
    })
  )
})

function collect(nodes: readonly ModuleNode[], out: CommandEntry[]) {
  for (const node of nodes) {
    const props = node.props ?? {}
    if (node.module === "sdoc.toolbox" && Array.isArray(props.groups)) {
      for (const raw of props.groups) {
        const group = toolboxGroupSchema.safeParse(raw)
        if (!group.success) continue
        for (const item of group.data.items) out.push({ ...item, group: group.data.label })
      }
    }
    const nested = z.array(moduleNodeSchema).safeParse(props.modules)
    if (nested.success) collect(nested.data, out)
  }
}

export function useCommandCatalog(): CommandEntry[] {
  const { data: structure } = useAppStructure()
  return useMemo(() => {
    const out: CommandEntry[] = []
    if (structure)
      collect(
        Object.values(structure.slots).flatMap((nodes) => nodes ?? []),
        out
      )
    return out
  }, [structure])
}
