/**
 * 座舱定义文档的内容类型：应用结构、模块定义、组件定义、类型定义、目录与组件树。
 * 业务类型（应用结构、导航、目录、仪表盘）的形状由 content-schemas.ts 的 zod 定义，这里只推导类型。
 * 这些都是文档（见 data/local-repo），内容即 DSL，可在画板的「源码」视图中查看与修改。
 * 应用结构是模板（template），由插槽与挂在插槽上的模块组成；模块是由组件组成的高级组件（widget），节点属性即 DSL 注入的属性。
 * 详见 docs/design/sdoc/cockpit.md「组件即文档」「中间态」
 *
 * @author AaronZZH & Kiro
 */

import type { z } from "zod"
import {
  appStructureContentSchema,
  directoryContentSchema,
  type moduleNodeSchema,
  type regionKeySchema,
  type regionSizeSchema,
  SDOC_LIST_SECTIONS,
  type slotKeySchema
} from "./content-schemas"

// 业务类型的内容形状由 content-schemas.ts 的 zod 定义，这里只推导类型，不另写一份
export { SDOC_LIST_SECTIONS }
export type SdocListSection = (typeof SDOC_LIST_SECTIONS)[number]
export type SlotKey = z.output<typeof slotKeySchema>
export type ResizableRegionKey = z.output<typeof regionKeySchema>
export type RegionSize = z.output<typeof regionSizeSchema>
export type ModuleNode = z.output<typeof moduleNodeSchema>
export type AppStructureContent = z.output<typeof appStructureContentSchema>
export type DirectoryContent = z.output<typeof directoryContentSchema>
/** 应用结构：文档元数据 + 内容 */
export interface AppStructureDoc extends AppStructureContent {
  uid: string
  kind: "template"
  typeName: "应用结构"
  title: string
}

/**
 * JSON Schema（draft 2020-12）对象，与 A2UI catalog 的组件属性写法一致。
 * 由代码中的 zod schema 经 z.toJSONSchema 生成（见 sense-ui/schema），不手写。
 */
export type JsonSchema = Record<string, unknown>
/** 动作的定义：组件经 emit 发出，文档的 on 决定做什么 */
export interface ActionDef {
  description: string
  /** 动作携带的值，没有则不写 */
  value?: string
}

/**
 * 模块定义文档：描述外壳插槽里挂载的一个高级模块（导航、工作区、工具箱……）。
 * 模块由代码实现，定义文档只描述它的对外契约：属于哪个组成部分、有哪些属性、读哪些文档、发哪些命令；
 * 内部用了哪些组件属于实现细节，不写。
 */
export interface ModuleDefDoc {
  uid: string
  kind: "widget"
  typeName: "模块"
  /** 模块键 */
  key: string
  title: string
  description: string
  /** 所属组成部分：外壳、导航区、工作区、属性区、监控区、命令行、工具箱、助理 */
  part: string
  /** 节点 props 的 JSON Schema（type 为 object） */
  props: JsonSchema
  /** 读取的文档类型，如 导航、目录、应用 */
  reads?: string[]
  /** 投递或订阅的命令 */
  commands?: string[]
  /**
   * 模块经 props 引用的数据文档：只写数据文档的类型名与经哪个属性引用；
   * 内容形状由该类型的类型文档定义（data/types.ts），不在模块定义里重复。没有数据文档的模块不写。
   */
  data?: ModuleDataDef
}

/** 模块引用的数据文档 */
export interface ModuleDataDef {
  /** 数据文档的业务类型名，对应一份类型文档，如 导航 */
  typeName: string
  /** 经哪个属性引用数据文档，如 source */
  prop: string
}

/**
 * 类型文档的内容（kind 为 type）：定义一类业务文档的基础种类、内容层与视图层形状、可用视图。
 * contentSchema 与 layoutsSchema 由 content-schemas.ts 的 zod 生成。
 */
export interface TypeDefContent {
  /** 业务类型名，即该类文档的 typeName */
  typeName: string
  /** 基础种类：实例继承该种类的全部行为 */
  baseKind: string
  /** 内容层的 JSON Schema */
  contentSchema: JsonSchema
  /** 视图层的 JSON Schema；没有视图层的类型不写 */
  layoutsSchema?: JsonSchema
  /** 该类文档的视图种类 */
  views: string[]
}

/** 模块定义文档的内容（标题与描述取自文档元数据） */
export type ModuleDefContent = Pick<
  ModuleDefDoc,
  "key" | "part" | "props" | "reads" | "commands" | "data"
>

/**
 * 数据绑定：属性值写成 { "@path": "/分区/…" } 时从数据模型读取（写法同 A2UI 的 DynamicValue，路径为 JSON Pointer）。
 * 分区：/content/…（文档内容层，只读）、/state/键/…（交互状态，向外逐层找最近声明了该键的作用域）、
 * /source/…（外部数据源，尚未接入）。见 docs/design/sdoc/cockpit.md「结构与数据分离」。
 */
export interface PathBinding {
  "@path": string
}

export function isPathBinding(value: unknown): value is PathBinding {
  return isRecord(value) && typeof value["@path"] === "string" && Object.keys(value).length === 1
}

/**
 * 动作绑定：组件发出动作后做什么。
 * - set：把动作的值写入交互状态，路径须为 /state/键（不进版本）；内容层只能经 command（指令）修改；
 * - command：经命令总线投递一条命令，payload 与动作的值（value）合并；shell. 开头投递到外壳，
 *   其余投递到所在画板（不在画板内时投递到焦点画板）。改文档必须走命令（指令）。
 */
export type WidgetActionBinding =
  | { set: string }
  | { command: string; payload?: Record<string, unknown> }

/**
 * 组件树节点：渲染引擎按 widget 键找到注册的组件，注入 props，children 与 slots 递归渲染。
 * 协作只经声明的端口：输入为 props（值可为 { "@path" } 绑定），输出为动作（on），组件之间不互相引用。
 */
export interface WidgetNode {
  /** 节点 ID：动作追踪与以后按 ID 投递时使用 */
  id?: string
  widget: string
  /** 属性；值写成 { "@path": "/content/…" } 或 { "@path": "/state/键" } 时从数据模型读取 */
  props?: Record<string, unknown>
  /** 动作绑定：动作名 → 绑定 */
  on?: Record<string, WidgetActionBinding>
  /** 交互状态：声明后本节点成为一个作用域，子孙节点经 /state/键 绑定与写入；值为初值 */
  state?: Record<string, unknown>
  children?: WidgetNode[]
  /** 具名槽位：容器组件按槽位摆放子节点，如 left、center、right */
  slots?: Record<string, WidgetNode[]>
}

/** 语义组件的实现层级：容器（摆放子组件）、原子（最小呈现单元）、复合（自带交互或自取数据的黑盒） */
export type WidgetTier = "container" | "atom" | "composite"

const WIDGET_TIERS: ReadonlySet<string> = new Set<WidgetTier>(["container", "atom", "composite"])

/** 组件定义文档的内容：语义组件的语义描述、可接受内容、属性、动作与渲染器键 */
export interface WidgetDefContent {
  key: string
  /** 实现层级，决定组件放哪里：容器与原子通用，进 sense-ui；复合按是否通用决定 */
  tier: WidgetTier
  /** 内容语义族（文本、媒体、数据、结构、行动）；容器与装饰类组件不填 */
  family?: string
  /**
   * 渲染器键：由代码实现的组件填写，须已在语义组件注册表登记；与 tree 二选一。
   * 代码实现的组件内部用了哪些组件属于实现细节，不写。
   */
  renderer?: string
  /**
   * 组件树：完全由 DSL 定义的组件填写，组件树即其实现；与 renderer 二选一。
   * 树中可用 { "@path": "/props/…" } 读取本组件收到的属性（渲染尚未接入）。
   */
  tree?: WidgetNode
  /** 组件树中用到的组件键：有 tree 时必填，须与树中出现的组件一致，用于依赖检查与按需加载渲染器 */
  uses?: string[]
  /** 能呈现的内容语义（见 runtime/semantics.ts 的词表）；属性期望的语义写在属性 schema 的 x-semantic */
  semantics: string[]
  /** 给 AI 的使用说明：适合什么数据、怎么摆放（同 A2UI catalog 的 instructions） */
  instructions?: string
  /** 属性的 JSON Schema（type 为 object） */
  props: JsonSchema
  /**
   * 动作定义：组件经 emit 发出、文档用 on 绑定的动作，动作名 → 定义。
   * A2UI 以 Action 类型的属性表达，这里单列，便于区分写交互状态与发命令。
   */
  actions: Record<string, ActionDef>
  /** 内建行为：组件自己处理、不经 emit、文档不能绑定的行为，名称 → 说明（如容器的右击与长按） */
  behaviors?: Record<string, string>
  /** 只能放在哪些组件中（组件键），同 A2UI 的 allowedParents；不写为不限 */
  allowedParents?: string[]
  /** 只能放哪些子组件（组件键），同 A2UI 的 allowedChildren；不写为不限 */
  allowedChildren?: string[]
  /** 向子组件提供的能力：名称 → 含义 */
  provides?: Record<string, string>
  /** 具名槽位：槽位名 → 含义，容器组件按槽位摆放子节点 */
  slots?: Record<string, string>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function isWidgetNode(value: unknown): value is WidgetNode {
  return isRecord(value) && typeof value.widget === "string"
}

export function isDirectoryContent(value: unknown): value is DirectoryContent {
  return directoryContentSchema.safeParse(value).success
}

export function isAppStructureContent(value: unknown): value is AppStructureContent {
  return appStructureContentSchema.safeParse(value).success
}
/** 属性 schema 的最小形状：JSON Schema 对象，type 为 object，properties 为对象 */
export function isPropsSchema(value: unknown): value is JsonSchema {
  return (
    isRecord(value) &&
    value.type === "object" &&
    (value.properties === undefined || isRecord(value.properties))
  )
}
function isActionDefs(value: unknown): boolean {
  return (
    isRecord(value) &&
    Object.values(value).every((def) => isRecord(def) && typeof def.description === "string")
  )
}

/** 组件树中出现的全部组件键（含 children 与 slots） */
export function collectWidgetKeys(node: WidgetNode, keys: Set<string> = new Set()): Set<string> {
  keys.add(node.widget)
  for (const child of node.children ?? []) collectWidgetKeys(child, keys)
  for (const nodes of Object.values(node.slots ?? {})) {
    for (const child of nodes) collectWidgetKeys(child, keys)
  }
  return keys
}

/**
 * 组件的实现方式是否合法：renderer 与 tree 恰有一个；有 tree 时 uses 须与树中的组件键一致。
 * 返回错误说明，合法时为 null。
 */
export function widgetImplementationError(value: Record<string, unknown>): string | null {
  const hasRenderer = typeof value.renderer === "string"
  const hasTree = value.tree !== undefined
  if (hasRenderer === hasTree) {
    return "renderer 与 tree 须恰有一个：代码实现填 renderer，DSL 定义填 tree"
  }
  if (hasRenderer) return value.uses === undefined ? null : "代码实现的组件不写 uses"
  if (!isWidgetNode(value.tree)) return "tree 须为组件树，根节点要有 widget 键"
  if (!Array.isArray(value.uses) || !value.uses.every((key) => typeof key === "string")) {
    return "DSL 定义的组件须有 uses：树中用到的组件键"
  }
  const actual = [...collectWidgetKeys(value.tree)].sort()
  const declared = [...new Set(value.uses as string[])].sort()
  return actual.join(",") === declared.join(",")
    ? null
    : `uses 与组件树不一致，树中用到：${actual.join("、")}`
}

export function isWidgetDefContent(value: unknown): value is WidgetDefContent {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    widgetImplementationError(value) === null &&
    typeof value.tier === "string" &&
    WIDGET_TIERS.has(value.tier) &&
    isPropsSchema(value.props) &&
    isActionDefs(value.actions) &&
    (value.instructions === undefined || typeof value.instructions === "string") &&
    (value.behaviors === undefined ||
      (isRecord(value.behaviors) &&
        Object.values(value.behaviors).every((item) => typeof item === "string")))
  )
}

export function isModuleDefContent(value: unknown): value is ModuleDefContent {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    typeof value.part === "string" &&
    isPropsSchema(value.props) &&
    (value.data === undefined ||
      (isRecord(value.data) &&
        typeof value.data.typeName === "string" &&
        typeof value.data.prop === "string"))
  )
}

export function isTypeDefContent(value: unknown): value is TypeDefContent {
  return (
    isRecord(value) &&
    typeof value.typeName === "string" &&
    typeof value.baseKind === "string" &&
    isPropsSchema(value.contentSchema) &&
    (value.layoutsSchema === undefined || isPropsSchema(value.layoutsSchema)) &&
    Array.isArray(value.views)
  )
}
