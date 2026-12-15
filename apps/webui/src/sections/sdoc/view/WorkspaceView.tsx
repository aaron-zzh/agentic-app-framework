/**
 * 数字座舱工作区页面：渲染应用结构文档 main 插槽中的模块（工作区、工具箱等）。
 * /sdoc 与 /sdoc/{短码} 都渲染本页面；地址栏与焦点画板双向同步，见 use-doc-url。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { SlotOutlet } from "@/features/sdoc/runtime/module-registry"
import { useDocUrlSync } from "@/features/sdoc/workspace/use-doc-url"

export function WorkspaceView() {
  useDocUrlSync()
  return (
    <div className="absolute inset-0">
      <SlotOutlet slot="main" />
    </div>
  )
}
