/**
 * 数字座舱模块注册表：模块键 → 实现与默认属性。外壳按应用结构文档挂载，节点 props 覆盖默认属性。
 * 结构文档中出现但未在此登记的模块键渲染占位。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Bot } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { AppLauncher } from "@/features/sdoc/apps/AppLauncher"
import { AssistantDock } from "@/features/sdoc/assistant/AssistantDock"
import { CommandLine } from "@/features/sdoc/command-line/CommandLine"
import { GestureControl } from "@/features/sdoc/gesture/GestureControl"
import { ImportDialog } from "@/features/sdoc/presentation/ImportDialog"
import { RecordDialog } from "@/features/sdoc/presentation/RecordDialog"
import { createModuleRegistry, defineModule } from "@/features/sdoc/runtime/module-registry"
import { TemplatePickerDialog } from "@/features/sdoc/templates/TemplatePickerDialog"
import { Toolbox } from "@/features/sdoc/toolbox/Toolbox"
import { Workspace } from "@/features/sdoc/workspace/Workspace"
import { CockpitMonitor } from "../../features/sdoc/monitor/CockpitMonitor"
import { CockpitNav } from "../../features/sdoc/nav/CockpitNav"
import { CockpitNavPanel } from "../../features/sdoc/nav/CockpitNavPanel"
import { CockpitProperties } from "../../features/sdoc/properties/CockpitProperties"
import { useCockpitStore } from "../../features/sdoc/shell/store"
import { CockpitTopbar } from "../../features/sdoc/topbar/CockpitTopbar"

/**
 * 助理模块：右下角浮动按钮 + 助理面板，开合状态属外壳界面状态。
 * 按钮固定在主区域右下角：按外壳写入的 CSS 变量让出右栏宽度与底栏高度。
 */
function CockpitAssistant() {
  const open = useCockpitStore((s) => s.assistantOpen)
  const setOpen = useCockpitStore((s) => s.setAssistantOpen)
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="icon-lg"
              aria-label="助理"
              aria-pressed={open}
              onClick={() => setOpen(true)}
              className="fixed z-40 size-12 rounded-full shadow-lg"
              style={{
                right: "calc(var(--cockpit-aside-width, 0px) + 1rem)",
                bottom: "calc(var(--cockpit-panel-height, 0px) + 1rem)"
              }}
            />
          }
        >
          <Bot className="size-5" />
        </TooltipTrigger>
        <TooltipContent side="left">助理</TooltipContent>
      </Tooltip>
      <AssistantDock open={open} onOpenChange={setOpen} />
    </>
  )
}

/** 应用列表模块：开合状态属外壳界面状态，应用清单由结构文档注入 */
function CockpitAppLauncher({ apps }: { apps: string[] }) {
  const open = useCockpitStore((s) => s.appsOpen)
  const setOpen = useCockpitStore((s) => s.setAppsOpen)
  return <AppLauncher open={open} onOpenChange={setOpen} apps={apps} />
}

export const cockpitModules = createModuleRegistry([
  defineModule("sdoc.topbar", CockpitTopbar, { history: [], actions: [] }),
  defineModule("sdoc.nav", CockpitNav, { source: "" }),
  defineModule("sdoc.nav-panel", CockpitNavPanel, {}),
  defineModule("sdoc.workspace", Workspace, { source: "" }),
  defineModule("sdoc.toolbox", Toolbox, { groups: [], radial: {} }),
  defineModule("sdoc.command-line", CommandLine, { placeholder: "" }),
  defineModule("sdoc.properties", CockpitProperties, {}),
  defineModule("sdoc.monitor", CockpitMonitor, {}),
  defineModule("sdoc.assistant", CockpitAssistant, {}),
  defineModule("sdoc.app-launcher", CockpitAppLauncher, { apps: [] }),
  defineModule("sdoc.presentation-import", ImportDialog, {}),
  defineModule("sdoc.presentation-record", RecordDialog, {}),
  defineModule("sdoc.template-picker", TemplatePickerDialog, {}),
  defineModule("sdoc.gesture-control", GestureControl, {})
])
