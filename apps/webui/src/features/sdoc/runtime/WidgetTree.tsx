/**
 * 组件树渲染：按节点的 widget 键从语义组件注册表取实现，注入 props，children 与 slots 递归渲染。
 * 是渲染引擎（DocSurface）组件树部分的中间实现，接入 @aaf/sense-ui 后由其替换，不保留两套。
 * 未注册或未实现的组件渲染占位并记一条调试告警，不影响其他节点。
 *
 * 数据模型（见 docs/design/sdoc/cockpit.md「结构与数据分离」）：每棵组件树一份，按根路径分区，
 * 属性值写成 { "@path": "/分区/…" } 即绑定（同 A2UI 的数据绑定，路径为 JSON Pointer）：
 * - /content/…：文档内容层，只读；改内容要发指令；
 * - /state/键/…：交互状态，声明了 state 的节点成为作用域，向外逐层找最近声明了该键的作用域，不进版本；
 * - /props/…：由 DSL 定义的组件收到的属性，只在该组件的组件树内可用；
 * - /source/数据源/…：外部数据源，见 source-registry；组件树根节点收集树中绑定的数据源，用 TanStack Query 读取，
 *   加载中值为空，未登记的数据源记告警。
 *
 * 由 DSL 定义的组件（组件定义文档有 tree）：节点的 widget 键不是代码组件时，按组件定义展开其组件树。
 * 节点的 props 先在外层解析（可绑定 /content 等），补上 schema 默认值后作为内层的 /props；
 * 内层与外层隔离：看不到外层的 /content、/source 与交互状态，只能经 props 接收数据，以保证组件可复用。
 *
 * 组件协作（见「组件协作」）：组件经 emit 发出动作，on 决定做什么：set 写入 /state/键，command 经命令总线投递；
 * - 每条动作记入调试日志（开发模式的调试弹窗中查看），便于排查谁影响了谁。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useQueries } from "@tanstack/react-query"
import { Puzzle } from "lucide-react"
import { createContext, useContext, useEffect, useMemo, useState } from "react"
import { useSdocWidgetDefs } from "../data/queries"
import type { JsonSchema } from "../sense-ui/core/schema"
import { useContainerScope } from "../sense-ui/widgets/container"
import { sdocDebug } from "./debug-log"
import { useSdocRuntime } from "./SdocRuntimeProvider"
import {
  isPathBinding,
  type WidgetActionBinding,
  type WidgetDefContent,
  type WidgetNode
} from "./structure"

/** 作用域：声明了 state 的节点持有的交互状态，按嵌套连成链 */
interface WidgetScope {
  values: Record<string, unknown>
  set: (key: string, value: unknown) => void
  parent: WidgetScope | null
}

const WidgetScopeContext = createContext<WidgetScope | null>(null)

/** 组件树的数据模型中只读的部分：文档内容层 */
const WidgetContentContext = createContext<unknown>(undefined)

/** 由 DSL 定义的组件收到的属性（/props），组件树外为 undefined */
const WidgetPropsContext = createContext<Record<string, unknown> | undefined>(undefined)

/** 正在展开的 DSL 组件键，用于发现组件树引用自身造成的循环 */
const DslStackContext = createContext<readonly string[]>([])

/** 组件树绑定的外部数据源：已读到的值、仍在加载的数据源、已登记的数据源 */
interface SourceData {
  values: Record<string, unknown>
  loading: ReadonlySet<string>
  known: ReadonlySet<string>
}

const EMPTY_SOURCES: SourceData = { values: {}, loading: new Set(), known: new Set() }

const SourceDataContext = createContext<SourceData>(EMPTY_SOURCES)

/** 最近声明了该键的作用域 */
function ownerOf(scope: WidgetScope | null, key: string): WidgetScope | null {
  for (let current = scope; current; current = current.parent) {
    if (Object.hasOwn(current.values, key)) return current
  }
  return null
}

function WidgetStateScope({
  initial,
  children
}: {
  initial: Record<string, unknown>
  children: React.ReactNode
}) {
  const parent = useContext(WidgetScopeContext)
  const [values, setValues] = useState(initial)
  const scope = useMemo<WidgetScope>(
    () => ({
      values,
      parent,
      set: (key, value) => setValues((prev) => ({ ...prev, [key]: value }))
    }),
    [values, parent]
  )
  return <WidgetScopeContext.Provider value={scope}>{children}</WidgetScopeContext.Provider>
}

function WidgetPlaceholder({ widgetKey }: { widgetKey: string }) {
  useEffect(() => {
    sdocDebug.warn("组件", `组件未实现：${widgetKey}`)
  }, [widgetKey])

  return (
    <div className="flex items-center gap-2 rounded-xl border border-dashed p-3 text-muted-foreground text-xs">
      <Puzzle className="size-4 shrink-0" />
      组件 <code>{widgetKey}</code> 尚未接入
    </div>
  )
}

function renderNodes(nodes: WidgetNode[] | undefined) {
  // 组件树来自文档，节点没有 ID 时以位置与键区分
  return nodes?.map((node, index) => (
    <WidgetTreeNode key={node.id ?? `${index}:${node.widget}`} node={node} />
  ))
}

/** JSON Pointer 拆段：/a/b → ["a", "b"]；~1 还原为 /，~0 还原为 ~；不以 / 开头或为空时返回 null */
function pointerSegments(path: string): string[] | null {
  if (!path.startsWith("/") || path.length < 2) return null
  return path
    .slice(1)
    .split("/")
    .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"))
}

/** 沿若干段取值，中途不是对象时为 undefined */
function walk(value: unknown, segments: string[]): unknown {
  let current = value
  for (const segment of segments) {
    current =
      typeof current === "object" && current !== null
        ? (current as Record<string, unknown>)[segment]
        : undefined
  }
  return current
}

/** 绑定可读的数据：文档内容层、DSL 组件收到的属性与外部数据源；交互状态经作用域链读取 */
interface DataSources {
  content: unknown
  props: Record<string, unknown> | undefined
  sources: SourceData
}

/** 按根路径分区取值：/content/…、/state/键/…、/props/…、/source/数据源/…；其他分区不支持 */
function readPath(
  scope: WidgetScope | null,
  data: DataSources,
  path: string
): { ok: boolean; value: unknown } {
  const segments = pointerSegments(path)
  if (!segments) return { ok: false, value: undefined }
  const [root, ...rest] = segments
  if (root === "content" || root === "props") {
    const source = root === "content" ? data.content : data.props
    return source === undefined
      ? { ok: false, value: undefined }
      : { ok: true, value: walk(source, rest) }
  }
  if (root === "source") {
    const [key, ...fields] = rest
    if (!key || !data.sources.known.has(key)) return { ok: false, value: undefined }
    // 加载中视为找到，值为空，避免加载期间误报
    if (data.sources.loading.has(key)) return { ok: true, value: undefined }
    return { ok: true, value: walk(data.sources.values[key], fields) }
  }
  if (root === "state") {
    const [key, ...fields] = rest
    const owner = key ? ownerOf(scope, key) : null
    return owner
      ? { ok: true, value: walk(owner.values[key], fields) }
      : { ok: false, value: undefined }
  }
  return { ok: false, value: undefined }
}

/** 补上属性 schema 中声明的默认值：只处理顶层属性，值为 undefined 时取 default */
function withDefaults(schema: JsonSchema, props: Record<string, unknown>): Record<string, unknown> {
  const properties = schema.properties
  if (typeof properties !== "object" || properties === null) return props
  const result = { ...props }
  for (const [name, def] of Object.entries(properties as Record<string, unknown>)) {
    if (result[name] !== undefined) continue
    if (typeof def === "object" && def !== null && "default" in def) {
      result[name] = (def as { default: unknown }).default
    }
  }
  return result
}

/** 解析属性中的 { "@path" } 绑定；返回解析后的属性与找不到的路径（告警由节点在挂载后记录） */
function resolveProps(
  props: Record<string, unknown> | undefined,
  scope: WidgetScope | null,
  data: DataSources
): { resolved: Record<string, unknown>; missing: string[] } {
  const resolved: Record<string, unknown> = {}
  const missing: string[] = []
  for (const [name, value] of Object.entries(props ?? {})) {
    if (!isPathBinding(value)) {
      resolved[name] = value
      continue
    }
    const read = readPath(scope, data, value["@path"])
    if (!read.ok) missing.push(value["@path"])
    resolved[name] = read.value
  }
  return { resolved, missing }
}

/**
 * 展开由 DSL 定义的组件：外层已解析好的属性补默认值后作为 /props；
 * 内层重置作用域链与内容层，只能经 /props 接收数据。
 */
function DslWidget({
  def,
  props
}: {
  def: WidgetDefContent & { tree: WidgetNode }
  props: Record<string, unknown>
}) {
  const stack = useContext(DslStackContext)
  const injected = withDefaults(def.props, props)
  return (
    <DslStackContext.Provider value={[...stack, def.key]}>
      <WidgetPropsContext.Provider value={injected}>
        <WidgetContentContext.Provider value={undefined}>
          <SourceDataContext.Provider value={EMPTY_SOURCES}>
            <WidgetScopeContext.Provider value={null}>
              <WidgetTreeNode node={def.tree} />
            </WidgetScopeContext.Provider>
          </SourceDataContext.Provider>
        </WidgetContentContext.Provider>
      </WidgetPropsContext.Provider>
    </DslStackContext.Provider>
  )
}

function WidgetNodeView({ node }: { node: WidgetNode }) {
  const { widgets, commands } = useSdocRuntime()
  const { data: widgetDefs, isLoading: defsLoading } = useSdocWidgetDefs()
  const scope = useContext(WidgetScopeContext)
  const content = useContext(WidgetContentContext)
  const dslProps = useContext(WidgetPropsContext)
  const sources = useContext(SourceDataContext)
  const dslStack = useContext(DslStackContext)
  const container = useContainerScope()
  const nodeLabel = node.id ?? node.widget
  const { resolved: props, missing } = resolveProps(node.props, scope, {
    content,
    props: dslProps,
    sources
  })
  const cyclic = dslStack.includes(node.widget)
  useEffect(() => {
    if (cyclic) sdocDebug.warn("组件", `${node.widget} 的组件树引用了自身，已停止展开`)
  }, [cyclic, node.widget])
  // 渲染时不改调试状态，找不到的绑定路径在挂载后记录
  const missingPaths = missing.join("、")
  useEffect(() => {
    if (missingPaths) {
      sdocDebug.warn("绑定", `${nodeLabel} 的绑定路径找不到或尚不支持：${missingPaths}`)
    }
  }, [nodeLabel, missingPaths])

  const Component = widgets.get(node.widget)?.component
  if (!Component) {
    // 组件定义加载完成前不显示占位，避免闪现与误报
    if (defsLoading) return null
    const def = widgetDefs?.get(node.widget)
    if (def?.tree && !cyclic) return <DslWidget def={{ ...def, tree: def.tree }} props={props} />
    return <WidgetPlaceholder widgetKey={node.widget} />
  }

  const emit = (action: string, value?: unknown) => {
    const binding: WidgetActionBinding | undefined = node.on?.[action]
    if (!binding) return
    sdocDebug.info("动作", `${nodeLabel} ${action}`, { value, binding })
    if ("set" in binding) {
      // 只写交互状态的顶层键：路径须为 /state/键；内容层只能经指令修改
      const segments = pointerSegments(binding.set)
      const key = segments?.length === 2 && segments[0] === "state" ? segments[1] : null
      const owner = key ? ownerOf(scope, key) : null
      if (key && owner) owner.set(key, value)
      else
        sdocDebug.warn(
          "动作",
          `${nodeLabel} 的 ${action} 写入 ${binding.set} 失败：路径须为 /state/键，且作用域中已声明该键`
        )
      return
    }
    const shell = binding.command.startsWith("shell.")
    commands.dispatch({
      target: shell
        ? { kind: "shell" }
        : container.boardId
          ? { kind: "board", boardId: container.boardId }
          : { kind: "focused" },
      type: binding.command,
      payload: value === undefined ? binding.payload : { ...binding.payload, value }
    })
  }

  const slots = Object.fromEntries(
    Object.entries(node.slots ?? {}).map(([name, nodes]) => [name, renderNodes(nodes)])
  )
  return (
    <Component props={props} slots={slots} emit={emit}>
      {renderNodes(node.children)}
    </Component>
  )
}

function WidgetTreeNode({ node }: { node: WidgetNode }) {
  if (!node.state) return <WidgetNodeView node={node} />
  return (
    <WidgetStateScope initial={node.state}>
      <WidgetNodeView node={node} />
    </WidgetStateScope>
  )
}

/** 组件树中绑定的数据源键（不进入 DSL 组件内部：组件内部只能经 props 接收数据） */
export function collectSourceKeys(node: WidgetNode, keys: Set<string> = new Set()): Set<string> {
  for (const value of Object.values(node.props ?? {})) {
    if (!isPathBinding(value)) continue
    const segments = pointerSegments(value["@path"])
    if (segments?.[0] === "source" && segments[1]) keys.add(segments[1])
  }
  for (const child of node.children ?? []) collectSourceKeys(child, keys)
  for (const nodes of Object.values(node.slots ?? {})) {
    for (const child of nodes) collectSourceKeys(child, keys)
  }
  return keys
}

/**
 * 组件树的根：node 为视图层的组件树，content 为文档内容层，供 /content 绑定读取；
 * 树中绑定的数据源在这里用 TanStack Query 读取，供 /source 绑定读取。
 */
export function WidgetTree({ node, content }: { node: WidgetNode; content?: unknown }) {
  const { docs, sources: registry } = useSdocRuntime()
  const keys = [...collectSourceKeys(node)].filter((key) => registry.has(key)).sort()
  const results = useQueries({
    queries: keys.map((key) => {
      const source = registry.get(key)
      if (!source) throw new Error(`数据源未登记：${key}`)
      return source.query(docs)
    })
  })
  const sourceData: SourceData = {
    values: Object.fromEntries(keys.map((key, index) => [key, results[index]?.data])),
    loading: new Set(keys.filter((_, index) => results[index]?.isLoading)),
    known: new Set(registry.keys())
  }
  return (
    <WidgetContentContext.Provider value={content}>
      <SourceDataContext.Provider value={sourceData}>
        <WidgetTreeNode node={node} />
      </SourceDataContext.Provider>
    </WidgetContentContext.Provider>
  )
}
