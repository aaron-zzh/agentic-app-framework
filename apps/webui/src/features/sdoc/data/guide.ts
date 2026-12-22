/**
 * 数字座舱新手向导（本地数据）：数字座舱应用文档的子文档，类型「向导」，完整文档。
 * 内容是步骤列表，每步按锚点名称突出界面上的一处（锚点由容器的 anchor 属性或 useGuideAnchor 登记）。
 * 从工具箱「新手向导」开始（命令 shell.guide），引导层逐步呈现；可在画板「源码」视图中修改步骤。
 * 内容形状由类型文档「向导」定义（zod 源头见 sense-ui/widgets/guide-layer.schema.ts 的 guideContentSchema）。
 *
 * @author AaronZZH & Kiro
 */

import type { z } from "zod"
import type { guideContentSchema } from "../sense-ui/widgets/guide-layer.schema"
import type { SdocDocSummary } from "./fixtures"

export const COCKPIT_GUIDE_UID = "0193f000-0000-7000-8000-00000000c004"
export const COCKPIT_GUIDE_CODE = "guide"

const content: z.input<typeof guideContentSchema> = {
  steps: [
    {
      anchor: "nav",
      icon: "compass",
      title: "导航",
      body: "空间、仪表盘、项目、我的都在这里。每一项都是一份文档，点击在焦点画板打开。",
      placement: "right"
    },
    {
      anchor: "topbar.history",
      icon: "house",
      title: "首页与前后",
      body: "首页回到欢迎文档；后退、前进在打开过的文档之间切换，地址栏是文档的短码，可以收藏和分享。"
    },
    {
      anchor: "workspace",
      icon: "layout-dashboard",
      title: "工作区",
      body: "最多同时打开 5 个画板。悬停画板标题左侧出现把手，拖动换位置，拖右下角调大小，现在就可以试试。",
      placement: "top",
      interactive: true
    },
    {
      anchor: "command-line",
      icon: "terminal",
      title: "命令行",
      body: "点这里或按 Ctrl+K 打开命令窗：输入 / 查看命令，也可以直接向焦点画板下指令；粘贴截图会先在输入框上方预览。",
      placement: "bottom"
    },
    {
      anchor: "topbar.modules",
      icon: "wrench",
      title: "工具箱",
      body: "所有能做成按钮的操作都在这里。右击画板或区域，会按位置弹出其中一部分。想再看一遍向导，也从这里开始。"
    },
    {
      anchor: "topbar.me",
      icon: "user-round",
      title: "我的",
      body: "点头像打开账号菜单：状态、主题、个人中心与退出登录都在里面。",
      placement: "left"
    }
  ]
}

export const COCKPIT_GUIDE_DOC: SdocDocSummary = {
  uid: COCKPIT_GUIDE_UID,
  shortCode: COCKPIT_GUIDE_CODE,
  title: "新手向导",
  kind: "document",
  typeName: "向导",
  icon: "map",
  summary: "数字座舱的子文档：第一次使用时逐步介绍导航、工作区、命令行、工具箱与我的",
  tags: [],
  updatedAt: "2026-12-14T00:00:00Z",
  views: ["text", "source"],
  content
}
