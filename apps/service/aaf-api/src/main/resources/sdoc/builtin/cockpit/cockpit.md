---
uid: 0193f000-0000-7000-8000-00000000c001
shortCode: cockpit
kind: template
typeName: 应用结构
title: 数字座舱
icon: layout-template
summary: 数字座舱应用：外壳各插槽挂载的模块与可调整区域的大小；包含导航区
tags: []
views: [text, source]
contains: [0193f000-0000-7000-8000-00000000c002, 0193f000-0000-7000-8000-00000000c003, 0193f000-0000-7000-8000-00000000c004]
revision: 3
---

# 数字座舱

数字座舱应用：外壳各插槽挂载的模块与可调整区域的大小；包含导航区

## 内容

```json content
{
  "slots": {
    "topbar": [
      {
        "id": "topbar",
        "module": "sdoc.topbar",
        "props": {
          "history": [
            "home",
            "back",
            "forward"
          ],
          "homeDocUid": "0193f000-0000-7000-8000-000000000001",
          "startModules": [
            {
              "id": "command-line",
              "module": "sdoc.command-line",
              "props": {
                "placeholder": "输入 / 查看命令"
              }
            }
          ],
          "modules": [
            {
              "id": "toolbox",
              "module": "sdoc.toolbox",
              "props": {
                "groups": [
                  {
                    "label": "编辑",
                    "items": [
                      {
                        "key": "new-doc",
                        "label": "从模板新建",
                        "icon": "file-plus",
                        "command": "doc.new"
                      },
                      {
                        "key": "pen",
                        "label": "神笔",
                        "icon": "pen-tool",
                        "command": "tool.pen"
                      },
                      {
                        "key": "shape",
                        "label": "形状",
                        "icon": "shapes",
                        "command": "tool.shape"
                      },
                      {
                        "key": "arrange",
                        "label": "排列布局",
                        "icon": "layout-template",
                        "command": "tool.arrange"
                      },
                      {
                        "key": "voice",
                        "label": "语音",
                        "icon": "mic",
                        "command": "tool.voice"
                      }
                    ]
                  },
                  {
                    "label": "在线演示",
                    "items": [
                      {
                        "key": "import-course",
                        "label": "导入课件",
                        "icon": "file-up",
                        "command": "doc.import"
                      },
                      {
                        "key": "record-video",
                        "label": "录制视频",
                        "icon": "clapperboard",
                        "command": "presentation.record"
                      }
                    ]
                  },
                  {
                    "label": "画板布局",
                    "items": [
                      {
                        "key": "view-bento",
                        "label": "自由排列",
                        "icon": "layout-dashboard",
                        "command": "shell.workspace-view",
                        "payload": {
                          "view": "bento"
                        }
                      },
                      {
                        "key": "view-panels",
                        "label": "分栏",
                        "icon": "layout-template",
                        "command": "shell.workspace-view",
                        "payload": {
                          "view": "panels"
                        }
                      },
                      {
                        "key": "layout-single",
                        "label": "单栏",
                        "icon": "square",
                        "command": "shell.layout",
                        "payload": {
                          "layout": "single"
                        }
                      },
                      {
                        "key": "layout-split",
                        "label": "左右",
                        "icon": "columns-2",
                        "command": "shell.layout",
                        "payload": {
                          "layout": "split"
                        }
                      },
                      {
                        "key": "layout-triple",
                        "label": "三栏",
                        "icon": "columns-3",
                        "command": "shell.layout",
                        "payload": {
                          "layout": "triple"
                        }
                      },
                      {
                        "key": "layout-twoThree",
                        "label": "上二下三",
                        "icon": "layout-grid",
                        "command": "shell.layout",
                        "payload": {
                          "layout": "twoThree"
                        }
                      }
                    ]
                  },
                  {
                    "label": "座舱",
                    "items": [
                      {
                        "key": "aside",
                        "label": "属性区",
                        "icon": "panel-right",
                        "command": "shell.aside"
                      },
                      {
                        "key": "panel",
                        "label": "监控",
                        "icon": "panel-bottom",
                        "command": "shell.panel"
                      },
                      {
                        "key": "theme",
                        "label": "亮暗",
                        "icon": "sun-moon",
                        "command": "shell.theme"
                      },
                      {
                        "key": "assistant",
                        "label": "助理",
                        "icon": "bot",
                        "command": "shell.assistant"
                      },
                      {
                        "key": "gesture",
                        "label": "手势控制",
                        "icon": "hand",
                        "command": "shell.gesture"
                      },
                      {
                        "key": "apps",
                        "label": "应用",
                        "icon": "layout-grid",
                        "command": "shell.apps"
                      },
                      {
                        "key": "settings",
                        "label": "设置",
                        "icon": "settings",
                        "command": "shell.settings"
                      }
                    ]
                  },
                  {
                    "label": "引导",
                    "items": [
                      {
                        "key": "guide",
                        "label": "新手向导",
                        "icon": "map",
                        "command": "shell.guide",
                        "payload": {
                          "guide": "guide"
                        }
                      },
                      {
                        "key": "guide-demo",
                        "label": "引导演示",
                        "icon": "sparkles",
                        "command": "shell.guide-mark",
                        "payload": {
                          "marks": [
                            {
                              "anchor": "nav",
                              "text": "从这里打开文档",
                              "icon": "mouse-pointer-click",
                              "placement": "right"
                            },
                            {
                              "anchor": "command-line",
                              "text": "按 Ctrl+K 输入命令",
                              "icon": "terminal",
                              "placement": "bottom",
                              "ttl": 8000
                            },
                            {
                              "anchor": "topbar.me",
                              "text": "账号在这里",
                              "icon": "user-round",
                              "placement": "bottom"
                            }
                          ]
                        }
                      },
                      {
                        "key": "guide-clear",
                        "label": "清除标记",
                        "icon": "eraser",
                        "command": "shell.guide-clear"
                      }
                    ]
                  }
                ],
                "radial": {
                  "kind:space": [
                    "arrange",
                    "shape",
                    "pen",
                    "layout-split",
                    "assistant",
                    "aside"
                  ],
                  "doc": [
                    "pen",
                    "shape",
                    "arrange",
                    "voice",
                    "assistant",
                    "aside"
                  ],
                  "empty": [
                    "new-doc",
                    "apps",
                    "assistant",
                    "layout-single",
                    "layout-split",
                    "layout-triple",
                    "layout-twoThree"
                  ],
                  "region:nav": [
                    "apps",
                    "settings",
                    "theme",
                    "assistant"
                  ],
                  "region:aside": [
                    "aside",
                    "theme",
                    "assistant"
                  ],
                  "region:panel": [
                    "panel",
                    "theme",
                    "assistant"
                  ]
                }
              }
            }
          ],
          "actions": [
            "calendar",
            "contacts",
            "notifications",
            "aside",
            "theme",
            "settings",
            "me"
          ]
        }
      }
    ],
    "nav": [
      {
        "id": "nav",
        "module": "sdoc.nav",
        "props": {
          "source": "0193f000-0000-7000-8000-00000000c002"
        }
      }
    ],
    "navPanel": [
      {
        "id": "nav-panel",
        "module": "sdoc.nav-panel"
      }
    ],
    "main": [
      {
        "id": "workspace",
        "module": "sdoc.workspace",
        "props": {
          "source": "0193f000-0000-7000-8000-00000000c003"
        }
      }
    ],
    "aside": [
      {
        "id": "properties",
        "module": "sdoc.properties"
      }
    ],
    "panel": [
      {
        "id": "monitor",
        "module": "sdoc.monitor"
      }
    ],
    "overlay": [
      {
        "id": "assistant",
        "module": "sdoc.assistant"
      },
      {
        "id": "presentation-import",
        "module": "sdoc.presentation-import"
      },
      {
        "id": "presentation-record",
        "module": "sdoc.presentation-record"
      },
      {
        "id": "template-picker",
        "module": "sdoc.template-picker"
      },
      {
        "id": "gesture-control",
        "module": "sdoc.gesture-control"
      },
      {
        "id": "app-launcher",
        "module": "sdoc.app-launcher",
        "props": {
          "apps": [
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
  "regions": {
    "aside": {
      "defaultSize": "288px",
      "minSize": "240px",
      "maxSize": "480px"
    },
    "panel": {
      "defaultSize": "200px",
      "minSize": "120px",
      "maxSize": "50%"
    }
  }
}
```
