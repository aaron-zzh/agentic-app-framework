/**
 * 数字座舱应用结构文档与模块定义文档（本地数据）：外壳按结构文档的插槽挂载模块，
 * 模块配置项取自节点 props。后端存储与 GraphQL 读取由后续故事接入。
 *
 * @author AaronZZH & Kiro
 */

import type { AppStructureDoc, ModuleDefDoc } from "../runtime/structure"
import { WELCOME_DOC_UID } from "./fixtures"

export const COCKPIT_STRUCTURE_UID = "0193f000-0000-7000-8000-00000000c001"

/** 工具箱「画板布局」条目：外壳操作 shell.layout */
function layoutItem(layout: string, label: string, icon: string) {
  return { key: `layout-${layout}`, label, icon, command: "shell.layout", payload: { layout } }
}

export const COCKPIT_STRUCTURE: AppStructureDoc = {
  uid: COCKPIT_STRUCTURE_UID,
  kind: "template",
  typeName: "应用结构",
  title: "数字座舱",
  slots: {
    topbar: [
      {
        id: "topbar",
        module: "sdoc.topbar",
        props: {
          modules: [
            {
              id: "toolbox",
              module: "sdoc.toolbox",
              props: {
                groups: [
                  {
                    label: "编辑",
                    items: [
                      { key: "pen", label: "神笔", icon: "pen-tool", command: "tool.pen" },
                      { key: "shape", label: "形状", icon: "shapes", command: "tool.shape" },
                      {
                        key: "arrange",
                        label: "排列布局",
                        icon: "layout-template",
                        command: "tool.arrange"
                      },
                      { key: "voice", label: "语音", icon: "mic", command: "tool.voice" }
                    ]
                  },
                  {
                    label: "画板布局",
                    items: [
                      layoutItem("single", "单栏", "square"),
                      layoutItem("split", "左右", "columns-2"),
                      layoutItem("triple", "三栏", "columns-3"),
                      layoutItem("twoThree", "上二下三", "layout-grid")
                    ]
                  },
                  {
                    label: "座舱",
                    items: [
                      { key: "aside", label: "属性区", icon: "panel-right", command: "shell.aside" },
                      { key: "panel", label: "监控", icon: "panel-bottom", command: "shell.panel" },
                      { key: "theme", label: "亮暗", icon: "sun-moon", command: "shell.theme" },
                      { key: "assistant", label: "助理", icon: "bot", command: "shell.assistant" },
                      { key: "apps", label: "应用", icon: "layout-grid", command: "shell.apps" },
                      { key: "settings", label: "设置", icon: "settings", command: "shell.settings" }
                    ]
                  }
                ],
                // 右击画板的环形菜单：取第一个配置了的上下文
                radial: {
                  "kind:space": ["arrange", "shape", "pen", "layout-split", "assistant", "aside"],
                  doc: ["pen", "shape", "arrange", "voice", "assistant", "aside"],
                  empty: [
                    "apps",
                    "assistant",
                    "layout-single",
                    "layout-split",
                    "layout-triple",
                    "layout-twoThree"
                  ]
                }
              }
            }
          ],
          actions: ["calendar", "contacts", "notifications", "aside", "theme", "settings", "me"]
        }
      }
    ],
    nav: [
      {
        id: "nav",
        module: "sdoc.nav",
        props: {
          title: "数字座舱",
          quick: [
            { key: "recent", label: "最近", icon: "clock" },
            { key: "favorites", label: "收藏", icon: "star" },
            { key: "tags", label: "标签", icon: "tags" }
          ],
          main: [
            { key: "spaces", label: "空间", icon: "globe" },
            { key: "dashboard", label: "仪表盘", icon: "layout-dashboard", app: "dashboard" },
            { key: "projects", label: "项目", icon: "folder-kanban", app: "projects" },
            { key: "me", label: "我的", icon: "chart-column", app: "my-stats" },
            { key: "apps", label: "应用", icon: "layout-grid" }
          ],
          secondary: [
            { key: "knowledge-map", label: "知识地图", icon: "network", app: "knowledge-map" },
            { key: "fifth-world", label: "第五世界", icon: "orbit", app: "fifth-world" },
            { key: "inbox", label: "收集箱", icon: "inbox" },
            { key: "contacts", label: "联系人", icon: "users" }
          ],
          bottom: [
            { key: "trash", label: "垃圾箱", icon: "trash" },
            { key: "settings", label: "设置", icon: "settings" }
          ]
        }
      }
    ],
    navPanel: [{ id: "nav-panel", module: "sdoc.nav-panel" }],
    main: [
      { id: "workspace", module: "sdoc.workspace", props: { welcomeDocUid: WELCOME_DOC_UID } },
      {
        id: "command-line",
        module: "sdoc.command-line",
        props: { placeholder: "/ 命令  ? 提问  @ 引用  # 标签  : 属性" }
      }
    ],
    aside: [{ id: "properties", module: "sdoc.properties" }],
    panel: [{ id: "monitor", module: "sdoc.monitor" }],
    overlay: [
      { id: "assistant", module: "sdoc.assistant" },
      {
        id: "app-launcher",
        module: "sdoc.app-launcher",
        props: {
          apps: [
            "dashboard",
            "knowledge-map",
            "fifth-world",
            "knowledge-base",
            "memory-palace",
            "study-room",
            "course",
            "presentation",
            "video-edit",
            "smart-diary",
            "exam-review",
            "projects",
            "my-stats",
            "creative-studio"
          ]
        }
      }
    ]
  },
  // 可拖动区域的默认大小与范围
  regions: {
    navPanel: { defaultSize: "256px", minSize: "200px", maxSize: "400px" },
    aside: { defaultSize: "288px", minSize: "240px", maxSize: "480px" },
    panel: { defaultSize: "200px", minSize: "120px", maxSize: "50%" }
  }
}

/** 模块定义文档：由组件组成的高级组件 */
export const SDOC_MODULE_DEFS: ModuleDefDoc[] = [
  {
    uid: "0193f000-0000-7000-8000-00000000d001",
    kind: "widget",
    typeName: "模块",
    key: "sdoc.topbar",
    title: "顶栏",
    description: "导航区的子槽，可收起：右侧工具箱、日历、联系人、通知、属性区、主题、设置与我的",
    widgets: ["sense.button"],
    props: { modules: "右侧操作前挂载的模块节点", actions: "显示的操作及顺序" }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000d002",
    kind: "widget",
    typeName: "模块",
    key: "sdoc.nav",
    title: "导航",
    description:
      "贴左通高，同 Studio 侧栏：品牌、最近收藏标签图标行；空间、仪表盘、项目、我的、应用；知识地图、第五世界、收集箱、联系人；底部垃圾箱、设置；右缘按钮折叠为图标栏",
    widgets: ["sense.nav-item"],
    props: {
      title: "品牌标题",
      quick: "品牌下方的图标行",
      main: "第一组导航项",
      secondary: "第二组导航项",
      bottom: "底部导航项"
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000d003",
    kind: "widget",
    typeName: "模块",
    key: "sdoc.nav-panel",
    title: "导航二级面板",
    description: "列出所选分区的文档，点击打开到焦点画板",
    widgets: ["sense.doc-list"],
    props: {}
  },
  {
    uid: "0193f000-0000-7000-8000-00000000d004",
    kind: "widget",
    typeName: "模块",
    key: "sdoc.workspace",
    title: "工作区",
    description: "1～5 个画板的布局、焦点、打开与关闭",
    widgets: ["sense.board"],
    props: { welcomeDocUid: "工作区为空时打开的欢迎文档" }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000d005",
    kind: "widget",
    typeName: "模块",
    key: "sdoc.toolbox",
    title: "工具箱",
    description: "顶栏右侧的图标下拉菜单，汇集所有能做成按钮的操作；右击画板按上下文弹出环形工具菜单；指令投递到画板，外壳操作投递到外壳",
    widgets: ["sense.menu", "sense.radial-menu"],
    props: { groups: "下拉菜单分组", radial: "环形菜单：上下文键 → 条目键" }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000d010",
    kind: "widget",
    typeName: "模块",
    key: "sdoc.command-line",
    title: "命令行",
    description: "主区域左下角的一级组件，Magic 文本输入投递到焦点画板",
    widgets: ["sense.command-line"],
    props: { placeholder: "命令行提示" }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000d006",
    kind: "widget",
    typeName: "模块",
    key: "sdoc.properties",
    title: "文档属性",
    description: "焦点画板文档的属性",
    widgets: ["sense.property-list"],
    props: {}
  },
  {
    uid: "0193f000-0000-7000-8000-00000000d007",
    kind: "widget",
    typeName: "模块",
    key: "sdoc.monitor",
    title: "监控",
    description: "底栏：助理进行中的任务及状态，消息与运行状态待接入",
    widgets: ["sense.notice-list"],
    props: {}
  },
  {
    uid: "0193f000-0000-7000-8000-00000000d008",
    kind: "widget",
    typeName: "模块",
    key: "sdoc.assistant",
    title: "助理",
    description: "右下角浮动按钮打开对话面板，对话与提案入口",
    widgets: ["sense.chat"],
    props: {}
  },
  {
    uid: "0193f000-0000-7000-8000-00000000d009",
    kind: "widget",
    typeName: "模块",
    key: "sdoc.app-launcher",
    title: "应用列表",
    description: "内置应用（智能模板）与挂载入口",
    widgets: ["sense.card-grid"],
    props: { apps: "列出的应用及顺序" }
  }
]
