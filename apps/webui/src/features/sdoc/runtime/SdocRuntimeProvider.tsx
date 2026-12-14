/**
 * 外壳运行时：向各模块提供文档解析、资源解析、命令总线、协作连接与模块注册表。
 * 属平台管道，按规范用 React Context 承载；服务端数据仍经 TanStack Query 读取。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { createContext, useContext, useState } from "react"
import { type CollabClient, createPlaceholderCollabClient } from "./collab"
import { type CommandBus, createLocalCommandBus } from "./command-bus"
import type { ModuleRegistry } from "./module-registry"
import {
  type AssetResolver,
  type DocResolver,
  localAssetResolver,
  localDocResolver
} from "./resolvers"

export interface SdocRuntime {
  docs: DocResolver
  assets: AssetResolver
  commands: CommandBus
  collab: CollabClient
  modules: ModuleRegistry
}

const SdocRuntimeContext = createContext<SdocRuntime | null>(null)

interface SdocRuntimeProviderProps {
  modules: ModuleRegistry
  children: React.ReactNode
}

export function SdocRuntimeProvider({ modules, children }: SdocRuntimeProviderProps) {
  // 命令总线与协作连接每个标签页一份，随外壳挂载创建
  const [runtime] = useState<SdocRuntime>(() => ({
    docs: localDocResolver,
    assets: localAssetResolver,
    commands: createLocalCommandBus(),
    collab: createPlaceholderCollabClient(),
    modules
  }))
  return <SdocRuntimeContext.Provider value={runtime}>{children}</SdocRuntimeContext.Provider>
}

export function useSdocRuntime(): SdocRuntime {
  const runtime = useContext(SdocRuntimeContext)
  if (!runtime) throw new Error("useSdocRuntime 必须在 SdocRuntimeProvider 内使用")
  return runtime
}
