/**
 * 模块定义文档（本地数据）：数字座舱各高级模块的定义，每份都是完整文档（kind 为 widget，类型「模块」）。
 * 格式见 docs/design/sdoc/cockpit.md「定义文档标准」，组织规则见「文档组织规则」。
 * 必填：key、part、props；选填：reads、commands、data。导航模块（sdoc.nav）是完整示例，其余先填必填项。
 * 定义只描述对外契约，模块内部用了哪些组件不写；props 由 module-props 中的 zod schema 生成 JSON Schema，不手写。
 * 后期存入数据库，经文档解析器读取。
 *
 * @author AaronZZH & Kiro
 */

import type { ModuleDefContent } from "../runtime/structure"
import { propsSchema } from "../sense-ui/core/schema"
import type { SdocDocSummary } from "./fixtures"
import {
  appLauncherProps,
  commandLineProps,
  emptyProps,
  navProps,
  shellProps,
  toolboxProps,
  topbarProps,
  workspaceProps
} from "./module-props"

/** 定义文档的版本时间：内置定义随代码发布，本地修改后由仓库改写 */
const DEFINED_AT = "2026-12-14T00:00:00Z"

/** 模块定义文档：元数据固定为 widget / 模块，内容为模块定义 */
function moduleDoc({
  uid,
  title,
  summary,
  ...content
}: { uid: string; title: string; summary: string } & ModuleDefContent): SdocDocSummary {
  return {
    uid,
    shortCode: `m-${content.key.replace(/^sdoc\./, "")}`,
    title,
    kind: "widget",
    typeName: "模块",
    icon: "shapes",
    summary,
    tags: [],
    updatedAt: DEFINED_AT,
    views: ["text", "source"],
    defaultView: "text",
    content
  }
}

export const SDOC_MODULE_DOCS: SdocDocSummary[] = [
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d000",
    key: "sdoc.shell",
    title: "外壳",
    summary:
      "数字座舱的一级结构：插槽与分区由代码固定（导航区含顶栏、导航、弹出的导航二级面板；主区域；右栏；底栏；浮层），挂什么模块与区域大小由应用结构文档决定",
    part: "外壳",
    props: propsSchema(shellProps)
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d001",
    key: "sdoc.topbar",
    title: "顶栏",
    summary:
      "导航区的子槽，可收起：左侧命令按钮，右侧工具箱、日历、联系人、通知、属性区、主题、设置与我的",
    part: "导航区",
    props: propsSchema(topbarProps)
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d002",
    key: "sdoc.nav",
    title: "导航模块",
    summary:
      "贴左通高，同 Studio 侧栏：品牌与按导航文档分组的导航项；导航项引用文档，目录在二级面板弹出列表，其他文档在焦点画板打开；导航项为命令时按其 command 经命令总线投递；右缘按钮折叠为图标栏",
    part: "导航区",
    props: propsSchema(navProps),
    reads: ["导航", "目录", "应用"],
    commands: ["shell.contacts"],
    data: { typeName: "导航", prop: "source" }
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d003",
    key: "sdoc.nav-panel",
    title: "导航二级面板",
    summary:
      "导航区的子槽：从导航右侧弹出的滚动列表，一次显示五项、弧形排列、中间抬高，每项是不透明的无边框卡片；渲染所选目录文档（按其查询列出文档），点击打开到焦点画板",
    part: "导航区",
    props: propsSchema(emptyProps),
    reads: ["目录"]
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d004",
    key: "sdoc.workspace",
    title: "工作区",
    summary: "1～5 个画板的排列、焦点、打开与关闭；按工作区文档的视图自由排列或分栏",
    part: "工作区",
    props: propsSchema(workspaceProps),
    reads: ["工作区"],
    commands: ["shell.layout", "shell.workspace-view"],
    data: { typeName: "工作区", prop: "source" }
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d005",
    key: "sdoc.toolbox",
    title: "工具箱",
    summary:
      "顶栏右侧的图标下拉菜单，汇集所有能做成按钮的操作；右击画板按上下文弹出环形工具菜单；指令投递到画板，外壳操作投递到外壳",
    part: "工具箱",
    props: propsSchema(toolboxProps),
    commands: ["shell.*", "tool.*"]
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d010",
    key: "sdoc.command-line",
    title: "命令行",
    summary: "顶栏左侧的命令按钮（Ctrl/⌘+K）打开居中命令窗，Magic 文本输入投递到焦点画板",
    part: "命令行",
    props: propsSchema(commandLineProps)
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d006",
    key: "sdoc.properties",
    title: "文档属性",
    summary: "焦点画板文档的属性",
    part: "属性区",
    props: propsSchema(emptyProps)
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d007",
    key: "sdoc.monitor",
    title: "监控",
    summary: "底栏：助理进行中的任务及状态，消息与运行状态待接入",
    part: "监控区",
    props: propsSchema(emptyProps)
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d008",
    key: "sdoc.assistant",
    title: "助理",
    summary: "右下角浮动按钮打开对话面板，对话与提案入口",
    part: "助理",
    props: propsSchema(emptyProps)
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d009",
    key: "sdoc.app-launcher",
    title: "应用列表",
    summary: "内置应用（智能模板）与挂载入口",
    part: "导航区",
    props: propsSchema(appLauncherProps),
    reads: ["应用"]
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d011",
    key: "sdoc.presentation-import",
    title: "导入课件",
    summary:
      "导入插件的模块（浮层）：收到 doc.import 时打开导入窗口，上传文件后提交后端导入任务，追加到焦点画板的文档或新建演示、文档",
    part: "工具箱",
    props: propsSchema(emptyProps),
    commands: ["doc.import"]
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d012",
    key: "sdoc.presentation-timeline",
    title: "时间线",
    summary:
      "剪辑插件的模块：演示的时间线，挂在监控区「剪辑」页签；编辑模式下按页、讲稿、配音（及开启时的数字人）轨道调时长与停顿，浏览模式下为页缩略图与播放控制",
    part: "工作区",
    props: propsSchema(emptyProps),
    commands: ["presentation.set-transcript", "presentation.narrate"]
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d013",
    key: "sdoc.presentation-record",
    title: "导出视频",
    summary:
      "导出视频插件的模块（浮层）：收到 presentation.record 时打开导出对话框，选分辨率、烧录字幕与叠加数字人，提交后端导出任务并显示进度与结果",
    part: "工具箱",
    props: propsSchema(emptyProps),
    commands: ["presentation.record"]
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d014",
    key: "sdoc.template-picker",
    title: "从模板新建",
    summary:
      "浮层：收到 doc.new 时打开模板库对话框，按分类筛选「空间 → 模板」中的模板，点「使用」套用模板新建文档并在焦点画板打开",
    part: "工具箱",
    props: propsSchema(emptyProps),
    reads: ["文件夹", "文档模板", "演示模板"],
    commands: ["doc.new"]
  }),
  moduleDoc({
    uid: "0193f000-0000-7000-8000-00000000d015",
    key: "sdoc.gesture-control",
    title: "手势控制",
    summary:
      "全局工具（浮层）：收到 shell.gesture 时开关摄像头手势识别（MediaPipe，本机计算）；识别到的手势以 gesture 指令投递到焦点画板，画板按当前视图定义的 gestures 转成指令，未定义的不接受",
    part: "工具箱",
    props: propsSchema(emptyProps),
    commands: ["shell.gesture", "gesture"]
  })
]
