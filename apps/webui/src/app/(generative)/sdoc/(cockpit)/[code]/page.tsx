/**
 * 数字座舱工作区，按短码打开文档：/sdoc/{短码}，刷新或粘贴链接时在焦点画板打开该文档（短码由页面从地址读取）。
 * /sdoc 下的静态页面（如 /sdoc/me）优先于本路由。
 *
 * @author AaronZZH & Kiro
 */

import { WorkspaceView } from "@/sections/sdoc/view/WorkspaceView"

export default function Page() {
  return <WorkspaceView />
}
