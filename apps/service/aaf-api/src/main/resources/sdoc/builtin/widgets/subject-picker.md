---
uid: 0193f000-0000-7000-8000-00000000e002
shortCode: w-subject-picker
kind: widget
typeName: 组件
title: 学科选择
icon: square
summary: 完全由 DSL 定义的示例组件：卡片里一个单选列表、一个当前值与一个按钮。学科列表由使用方经 items 注入（通常绑定文档内容层），选中项是组件自己的交互状态
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 学科选择

完全由 DSL 定义的示例组件：卡片里一个单选列表、一个当前值与一个按钮。学科列表由使用方经 items 注入（通常绑定文档内容层），选中项是组件自己的交互状态

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.subject-picker",
  "tier": "composite",
  "semantics": [
    "choice-list"
  ],
  "instructions": "带标题的卡片式单选：items 注入选项列表数据，组件自己管选中状态",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "title": {
        "default": "学科选择",
        "description": "卡片标题",
        "type": "string"
      },
      "items": {
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "value": {
              "type": "string",
              "description": "选项的值"
            },
            "label": {
              "type": "string",
              "description": "显示名"
            }
          },
          "required": [
            "value",
            "label"
          ]
        },
        "x-semantic": "choice-list",
        "description": "可选的学科：value 为值，label 为显示名；通常绑定文档内容层",
        "x-fit": {
          "minItems": 2,
          "maxItems": 8
        }
      },
      "valueLabel": {
        "default": "当前学科",
        "description": "选中值前的说明",
        "type": "string"
      }
    },
    "required": [
      "items"
    ]
  },
  "actions": {},
  "tree": {
    "widget": "sense.card",
    "props": {
      "title": {
        "@path": "/props/title"
      },
      "badge": "示例"
    },
    "state": {
      "subject": null
    },
    "children": [
      {
        "id": "subjects",
        "widget": "sense.option-list",
        "props": {
          "items": {
            "@path": "/props/items"
          },
          "selected": {
            "@path": "/state/subject"
          }
        },
        "on": {
          "select": {
            "set": "/state/subject"
          }
        }
      },
      {
        "id": "subject-value",
        "widget": "sense.value",
        "props": {
          "label": {
            "@path": "/props/valueLabel"
          },
          "empty": "未选择",
          "value": {
            "@path": "/state/subject"
          }
        }
      },
      {
        "id": "open-monitor",
        "widget": "sense.button",
        "props": {
          "label": "开合监控区",
          "icon": "panel-bottom"
        },
        "on": {
          "press": {
            "command": "shell.panel"
          }
        }
      }
    ]
  },
  "uses": [
    "sense.card",
    "sense.option-list",
    "sense.value",
    "sense.button"
  ]
}
```
