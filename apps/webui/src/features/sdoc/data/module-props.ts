/**
 * 数字座舱各模块的属性 schema（zod 源头）：模块定义文档中的 props 由它们生成 JSON Schema。
 * 模块实现以后可用 z.infer 取 props 类型，代码与定义只维护这一份。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import { docRef } from "../sense-ui/core/schema"

/** 没有属性的模块 */
export const emptyProps = z.object({})

export const shellProps = z.object({
  slots: z.record(z.string(), z.array(z.unknown())).describe("各插槽按顺序挂载的模块节点"),
  regions: z.record(z.string(), z.unknown()).optional().describe("右栏、底栏的默认大小与范围")
})

export const topbarProps = z.object({
  history: z
    .array(z.enum(["home", "back", "forward"]))
    .default([])
    .describe("左侧的首页、后退、前进按钮及顺序"),
  homeDocUid: docRef("首页按钮打开的文档；不写时回到工作区 /sdoc").optional(),
  startModules: z.array(z.unknown()).default([]).describe("左侧历史导航之后挂载的模块节点"),
  modules: z.array(z.unknown()).default([]).describe("右侧操作前挂载的模块节点"),
  actions: z.array(z.string()).default([]).describe("显示的操作及顺序")
})

export const navProps = z.object({
  source: docRef("导航区数据文档（类型为「导航」）的 uid，由数字座舱应用结构注入")
})

export const workspaceProps = z.object({
  source: docRef("工作区数据文档（类型为「工作区」）的 uid，由数字座舱应用结构注入")
})

export const toolboxProps = z.object({
  groups: z
    .array(z.unknown())
    .default([])
    .describe("下拉菜单分组：分组名与条目（键、名称、图标、命令）"),
  radial: z
    .record(z.string(), z.array(z.string()))
    .default({})
    .describe("环形菜单：上下文键 → 条目键")
})

export const commandLineProps = z.object({
  placeholder: z.string().default("").describe("命令窗输入框的提示"),
  label: z.string().default("命令").describe("顶栏命令按钮上的文字"),
  shortcut: z
    .string()
    .default("mod+k")
    .describe("打开命令窗的快捷键，如 mod+k（mod 在 Mac 上为 ⌘，其他平台为 Ctrl）")
})

export const appLauncherProps = z.object({
  apps: z.array(z.string()).default([]).describe("列出的应用键及顺序")
})
