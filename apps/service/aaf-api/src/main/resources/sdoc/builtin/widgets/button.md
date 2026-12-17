---
uid: 0193f000-0000-7000-8000-00000000e006
shortCode: w-button
kind: widget
typeName: 组件
title: 按钮
icon: square
summary: 带可选图标的按钮，点击发出 press
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 按钮

带可选图标的按钮，点击发出 press

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.button",
  "tier": "atom",
  "family": "行动",
  "renderer": "ButtonWidget",
  "semantics": [
    "action"
  ],
  "instructions": "触发一次操作，press 绑定命令；label 用动词开头",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "label": {
        "type": "string",
        "description": "按钮文字"
      },
      "icon": {
        "description": "lucide 图标名，如 panel-bottom",
        "type": "string"
      }
    },
    "required": [
      "label"
    ]
  },
  "actions": {
    "press": {
      "description": "点击"
    }
  }
}
```
