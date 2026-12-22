/**
 * 数字座舱应用文档（本地数据）：类型「应用结构」，完整文档。
 * 内容是外壳各插槽挂载的模块（节点 props 注入模块）与可调整区域的大小；包含子文档「导航区」。
 * 内容形状由类型文档「应用结构」定义（zod 源头见 runtime/content-schemas.ts 的 appStructureContentSchema）。
 * 组织规则见 docs/design/sdoc/cockpit.md「文档组织规则」。
 *
 * @author AaronZZH & Kiro
 */

import type { AppStructureContent } from "../runtime/structure"
import { type SdocDocSummary, WELCOME_DOC_UID } from "./fixtures"
import { COCKPIT_GUIDE_CODE, COCKPIT_GUIDE_UID } from "./guide"
import { COCKPIT_NAV_UID } from "./nav"
import { WORKSPACE_DOC_UID } from "./workspace"

export const COCKPIT_STRUCTURE_UID = "0193f000-0000-7000-8000-00000000c001"
/** 工具箱「画板布局」条目：外壳操作 shell.layout */
function layoutItem(layout: string, label: string, icon: string) {
  return { key: `layout-${layout}`, label, icon, command: "shell.layout", payload: { layout } }
}

/** 工具箱「画板布局」条目：切换工作区文档的视图 shell.workspace-view */
function viewItem(view: string, label: string, icon: string) {
  return { key: `view-${view}`, label, icon, command: "shell.workspace-view", payload: { view } }
}

const content: AppStructureContent = {
  slots: {
    topbar: [
      {
        id: "topbar",
        module: "sdoc.topbar",
        props: {
          history: ["home", "back", "forward"],
          homeDocUid: WELCOME_DOC_UID,
          startModules: [
            {
              id: "command-line",
              module: "sdoc.command-line",
              props: { placeholder: "输入 / 查看命令" }
            }
          ],
          modules: [
            {
              id: "toolbox",
              module: "sdoc.toolbox",
              props: {
                groups: [
                  {
                    label: "编辑",
                    items: [
                      {
                        key: "new-doc",
                        label: "从模板新建",
                        icon: "file-plus",
                        command: "doc.new"
                      },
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
                  // 在线演示的插件命令：导入插件、导出视频插件（见 data/presentation.ts）
                  {
                    label: "在线演示",
                    items: [
                      {
                        key: "import-course",
                        label: "导入课件",
                        icon: "file-up",
                        command: "doc.import"
                      },
                      {
                        key: "record-video",
                        label: "导出视频",
                        icon: "clapperboard",
                        command: "presentation.record"
                      }
                    ]
                  },
                  {
                    label: "画板布局",
                    items: [
                      viewItem("bento", "自由排列", "layout-dashboard"),
                      viewItem("panels", "分栏", "layout-template"),
                      layoutItem("single", "单栏", "square"),
                      layoutItem("split", "左右", "columns-2"),
                      layoutItem("triple", "三栏", "columns-3"),
                      layoutItem("twoThree", "上二下三", "layout-grid")
                    ]
                  },
                  {
                    label: "座舱",
                    items: [
                      {
                        key: "aside",
                        label: "属性区",
                        icon: "panel-right",
                        command: "shell.aside"
                      },
                      { key: "panel", label: "监控", icon: "panel-bottom", command: "shell.panel" },
                      { key: "theme", label: "亮暗", icon: "sun-moon", command: "shell.theme" },
                      { key: "assistant", label: "助理", icon: "bot", command: "shell.assistant" },
                      {
                        key: "gesture",
                        label: "手势控制",
                        icon: "hand",
                        command: "shell.gesture"
                      },
                      { key: "apps", label: "应用", icon: "layout-grid", command: "shell.apps" },
                      {
                        key: "settings",
                        label: "设置",
                        icon: "settings",
                        command: "shell.settings"
                      }
                    ]
                  },
                  {
                    label: "引导",
                    items: [
                      {
                        key: "guide",
                        label: "新手向导",
                        icon: "map",
                        command: "shell.guide",
                        payload: { guide: COCKPIT_GUIDE_CODE }
                      },
                      // 演示 AI 引导：同时在几处打标记；以后由助理经工具调用发出同一条命令
                      {
                        key: "guide-demo",
                        label: "引导演示",
                        icon: "sparkles",
                        command: "shell.guide-mark",
                        payload: {
                          marks: [
                            {
                              anchor: "nav",
                              text: "从这里打开文档",
                              icon: "mouse-pointer-click",
                              placement: "right"
                            },
                            {
                              anchor: "command-line",
                              text: "按 Ctrl+K 输入命令",
                              icon: "terminal",
                              placement: "bottom",
                              ttl: 8000
                            },
                            {
                              anchor: "topbar.me",
                              text: "账号在这里",
                              icon: "user-round",
                              placement: "bottom"
                            }
                          ]
                        }
                      },
                      {
                        key: "guide-clear",
                        label: "清除标记",
                        icon: "eraser",
                        command: "shell.guide-clear"
                      }
                    ]
                  }
                ],
                // 右击或长按容器的环形菜单：上下文从内到外冒泡，取第一个配置了的
                radial: {
                  "kind:space": ["arrange", "shape", "pen", "layout-split", "assistant", "aside"],
                  doc: ["pen", "shape", "arrange", "voice", "assistant", "aside"],
                  empty: [
                    "new-doc",
                    "apps",
                    "assistant",
                    "layout-single",
                    "layout-split",
                    "layout-triple",
                    "layout-twoThree"
                  ],
                  "region:nav": ["apps", "settings", "theme", "assistant"],
                  "region:aside": ["aside", "theme", "assistant"],
                  "region:panel": ["panel", "theme", "assistant"]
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
        props: { source: COCKPIT_NAV_UID }
      }
    ],
    navPanel: [{ id: "nav-panel", module: "sdoc.nav-panel" }],
    main: [{ id: "workspace", module: "sdoc.workspace", props: { source: WORKSPACE_DOC_UID } }],
    aside: [{ id: "properties", module: "sdoc.properties" }],
    panel: [{ id: "monitor", module: "sdoc.monitor" }],
    overlay: [
      { id: "assistant", module: "sdoc.assistant" },
      { id: "presentation-import", module: "sdoc.presentation-import" },
      { id: "presentation-record", module: "sdoc.presentation-record" },
      { id: "template-picker", module: "sdoc.template-picker" },
      { id: "gesture-control", module: "sdoc.gesture-control" },
      {
        id: "app-launcher",
        module: "sdoc.app-launcher",
        props: {
          apps: [
            "knowledge-map",
            "fifth-world",
            "knowledge-base",
            "memory-palace",
            "study-room",
            "course",
            "presentation",
            "video-edit",
            "file-manager",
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
    aside: { defaultSize: "288px", minSize: "240px", maxSize: "480px" },
    panel: { defaultSize: "200px", minSize: "120px", maxSize: "50%" }
  }
}

export const COCKPIT_APP_DOC: SdocDocSummary = {
  uid: COCKPIT_STRUCTURE_UID,
  shortCode: "cockpit",
  title: "数字座舱",
  kind: "template",
  typeName: "应用结构",
  icon: "layout-template",
  summary: "数字座舱应用：外壳各插槽挂载的模块与可调整区域的大小；包含导航区",
  tags: [],
  updatedAt: "2026-12-14T00:00:00Z",
  views: ["text", "source"],
  content,
  // 包含关系：导航区、工作区与新手向导是独立文档，这里只记引用
  contains: [COCKPIT_NAV_UID, WORKSPACE_DOC_UID, COCKPIT_GUIDE_UID]
}
