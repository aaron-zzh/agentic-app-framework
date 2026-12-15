/**
 * 外壳操作处理：订阅命令总线中投递到外壳的命令（shell.*），改座舱界面状态。
 * 工具箱、快捷键、语音与助理都经命令总线触发同一组外壳操作，不直接改外壳状态。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useTheme } from "next-themes"
import { useEffect } from "react"
import { SDOC_DIR_UIDS } from "@/features/sdoc/data/fixtures"
import { useSdocRuntime } from "@/features/sdoc/runtime/SdocRuntimeProvider"
import {
  useWorkspaceStore,
  WORKSPACE_VIEWS,
  type WorkspaceLayout,
  type WorkspaceViewKey
} from "@/features/sdoc/workspace/workspace-store"
import { useCockpitStore } from "../../features/sdoc/shell/store"

const LAYOUTS: ReadonlySet<string> = new Set<WorkspaceLayout>([
  "single",
  "split",
  "triple",
  "twoThree"
])

function isWorkspaceLayout(value: unknown): value is WorkspaceLayout {
  return typeof value === "string" && LAYOUTS.has(value)
}

function isWorkspaceView(value: unknown): value is WorkspaceViewKey {
  return typeof value === "string" && (WORKSPACE_VIEWS as readonly string[]).includes(value)
}

export function CockpitShellCommands() {
  const { commands } = useSdocRuntime()
  const { resolvedTheme, setTheme } = useTheme()

  useEffect(
    () =>
      commands.subscribe(({ target, type, payload }) => {
        if (target.kind !== "shell") return
        // 每次从 store 读取最新状态，订阅不随界面状态重建
        const cockpit = useCockpitStore.getState()
        switch (type) {
          case "shell.layout":
            // 布局来自文档注入的命令参数，非法值忽略
            if (isWorkspaceLayout(payload?.layout)) {
              useWorkspaceStore.getState().setLayout(payload.layout)
            }
            break
          case "shell.workspace-view":
            // 视图来自文档注入的命令参数，非法值忽略
            if (isWorkspaceView(payload?.view)) {
              useWorkspaceStore.getState().setView(payload.view)
            }
            break
          case "shell.aside":
            cockpit.toggleAside()
            break
          case "shell.panel":
            cockpit.togglePanel()
            break
          case "shell.theme":
            setTheme(resolvedTheme === "dark" ? "light" : "dark")
            break
          case "shell.assistant":
            cockpit.setAssistantOpen(true)
            break
          case "shell.apps":
            cockpit.setAppsOpen(true)
            break
          case "shell.settings":
            cockpit.openNavPanel(SDOC_DIR_UIDS.system)
            break
        }
      }),
    [commands, resolvedTheme, setTheme]
  )

  return null
}
