/**
 * 模块注册表与插槽渲染：外壳按应用结构文档的插槽挂载模块，模块属性由节点 props 注入。
 * 未注册的模块键渲染占位卡片并记一条调试告警，不影响其他插槽。
 *
 * @example
 * const registry = createModuleRegistry([
 *   defineModule("sdoc.nav", CockpitNav, { main: [], bottom: [] })
 * ])
 * <SlotOutlet slot="nav" />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Puzzle } from "lucide-react"
import { useEffect } from "react"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { useAppStructure, useModuleDef } from "../data/queries"
import { sdocDebug } from "./debug-log"
import { useSdocRuntime } from "./SdocRuntimeProvider"
import type { ModuleNode, SlotKey } from "./structure"

export interface RegisteredModule {
  key: string
  render: (node: ModuleNode) => React.ReactNode
}

export type ModuleRegistry = ReadonlyMap<string, RegisteredModule>

/**
 * 登记一个模块实现：节点 props 浅合并到默认属性上再注入组件。
 * 节点 props 来自文档，属性 schema 校验接入前按默认属性的类型解释。
 */
export function defineModule<P extends object>(
  key: string,
  Component: React.ComponentType<P>,
  defaults: P
): RegisteredModule {
  return {
    key,
    render: (node) => <Component key={node.id} {...defaults} {...(node.props as Partial<P>)} />
  }
}

export function createModuleRegistry(modules: RegisteredModule[]): ModuleRegistry {
  return new Map(modules.map((module) => [module.key, module]))
}

function ModulePlaceholder({ node }: { node: ModuleNode }) {
  const { data: def } = useModuleDef(node.module)

  useEffect(() => {
    sdocDebug.warn("模块", `模块未注册：${node.module}（节点 ${node.id}）`)
  }, [node.module, node.id])

  return (
    <Empty className="m-2 rounded-xl border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Puzzle />
        </EmptyMedia>
        <EmptyTitle>{def?.title ?? node.module}</EmptyTitle>
        <EmptyDescription>
          模块 <code>{node.module}</code> 尚未接入{def ? `：${def.description}` : ""}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function ModuleOutlet({ node }: { node: ModuleNode }) {
  const { modules } = useSdocRuntime()
  const registered = modules.get(node.module)
  if (!registered) return <ModulePlaceholder key={node.id} node={node} />
  return registered.render(node)
}

/** 渲染应用结构文档中某个插槽挂载的全部模块 */
export function SlotOutlet({ slot }: { slot: SlotKey }) {
  const { data: structure } = useAppStructure()
  const nodes = structure?.slots[slot] ?? []
  return (
    <>
      {nodes.map((node) => (
        <ModuleOutlet key={node.id} node={node} />
      ))}
    </>
  )
}
