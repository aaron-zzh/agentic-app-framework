/**
 * 工具箱：顶栏右侧的图标按钮，点开为下拉菜单，汇集所有能做成按钮的操作。
 * 菜单分组与条目由应用结构文档注入；每个条目对应一条命令：
 * shell. 开头的投递到外壳（只改座舱界面状态），其余投递到焦点画板（指令）。
 * 右击或长按画板时按上下文弹出环形工具菜单（RadialMenu），从同一组条目中选出一部分。
 * 命令行是独立的一级组件，见 command-line/CommandLine。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Wrench } from "lucide-react"
import { Fragment } from "react"
import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import type { SdocCommand } from "../runtime/command-bus"
import { getSdocIcon } from "../runtime/icons"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { RadialMenu } from "./RadialMenu"

/** 工具箱条目：一个菜单项对应一条命令 */
export interface ToolboxItem {
  key: string
  label: string
  icon: string
  /** 命令名：shell. 开头为外壳操作，其余为投递到焦点画板的指令 */
  command: string
  payload?: Record<string, unknown>
}

export interface ToolboxGroup {
  label: string
  items: ToolboxItem[]
}

export interface ToolboxProps {
  /** 下拉菜单的分组 */
  groups: ToolboxGroup[]
  /** 右击画板的环形菜单：上下文键（kind:种类、doc、empty）→ 条目键 */
  radial: Record<string, string[]>
}

/** 条目对应的命令：shell. 开头投递到外壳，其余投递到焦点画板 */
export function toolboxCommand(item: ToolboxItem): SdocCommand {
  return {
    target: item.command.startsWith("shell.") ? { kind: "shell" } : { kind: "focused" },
    type: item.command,
    payload: item.payload
  }
}

export function Toolbox({ groups, radial }: ToolboxProps) {
  const { commands } = useSdocRuntime()

  return (
    <>
      <RadialMenu groups={groups} radial={radial} />
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="工具箱"
          title="工具箱"
          className={buttonVariants({ variant: "ghost", size: "icon" })}
        >
          <Wrench className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {groups.map((group, index) => (
            <Fragment key={group.label}>
              {index > 0 && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
                {group.items.map((item) => {
                  const Icon = getSdocIcon(item.icon)
                  return (
                    <DropdownMenuItem
                      key={item.key}
                      onClick={() => commands.dispatch(toolboxCommand(item))}
                    >
                      <Icon className="size-4" />
                      {item.label}
                    </DropdownMenuItem>
                  )
                })}
              </DropdownMenuGroup>
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
