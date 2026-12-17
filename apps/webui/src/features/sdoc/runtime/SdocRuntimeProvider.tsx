/**
 * 外壳运行时：向各模块提供文档解析、资源解析、命令总线、协作连接、模块注册表、语义组件注册表、视图种类注册表与数据源注册表。
 * 同时作为语义组件的宿主（SenseUiProvider）：诊断进调试面板、图标取座舱图标表、素材经 CDN、容器的上下文菜单为环形工具菜单。
 * 属平台管道，按规范用 React Context 承载；服务端数据仍经 TanStack Query 读取。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { createContext, useContext, useState } from "react"
import { $url } from "@/lib/utils"
import { type SenseUiHost, SenseUiProvider } from "../sense-ui/core/provider"
import type { WidgetRegistry } from "../sense-ui/core/registry"
import { useRadialMenuStore } from "../toolbox/radial-store"
import { type CollabClient, createPlaceholderCollabClient } from "./collab"
import { type CommandBus, createLocalCommandBus } from "./command-bus"
import { sdocDebug } from "./debug-log"
import { getSdocIcon } from "./icons"
import { graphqlDocResolver } from "./graphql-doc-resolver"
import type { ModuleRegistry } from "./module-registry"
import { type AssetResolver, type DocResolver, localAssetResolver } from "./resolvers"
import type { SourceRegistry } from "./source-registry"
import type { ViewRegistry } from "./view-registry"

export interface SdocRuntime {
  docs: DocResolver
  assets: AssetResolver
  commands: CommandBus
  collab: CollabClient
  modules: ModuleRegistry
  widgets: WidgetRegistry
  views: ViewRegistry
  sources: SourceRegistry
}

const SdocRuntimeContext = createContext<SdocRuntime | null>(null)

/** 语义组件的宿主能力 */
const SENSE_UI_HOST: SenseUiHost = {
  report: (source, message, detail) => sdocDebug.warn(source, message, detail),
  icon: getSdocIcon,
  asset: (path) => $url.cdn(path),
  loadAsset: (ref) => localAssetResolver.load(ref),
  openMenu: (request) => {
    const radial = useRadialMenuStore.getState()
    // 菜单已打开（如触屏长按后浏览器补发的 contextmenu）时不重复打开
    if (request.mode === "sticky" && radial.request) return
    radial.open(request)
  }
}

interface SdocRuntimeProviderProps {
  modules: ModuleRegistry
  widgets: WidgetRegistry
  views: ViewRegistry
  sources: SourceRegistry
  children: React.ReactNode
}

export function SdocRuntimeProvider({
  modules,
  widgets,
  views,
  sources,
  children
}: SdocRuntimeProviderProps) {
  // 命令总线与协作连接每个标签页一份，随外壳挂载创建
  const [runtime] = useState<SdocRuntime>(() => ({
    docs: graphqlDocResolver,
    assets: localAssetResolver,
    commands: createLocalCommandBus(),
    collab: createPlaceholderCollabClient(),
    modules,
    widgets,
    views,
    sources
  }))
  return (
    <SdocRuntimeContext.Provider value={runtime}>
      <SenseUiProvider value={SENSE_UI_HOST}>{children}</SenseUiProvider>
    </SdocRuntimeContext.Provider>
  )
}

export function useSdocRuntime(): SdocRuntime {
  const runtime = useContext(SdocRuntimeContext)
  if (!runtime) throw new Error("useSdocRuntime 必须在 SdocRuntimeProvider 内使用")
  return runtime
}
