---
uid: 0193f000-0000-7000-8000-00000000f007
shortCode: t-guide
kind: type
typeName: 类型
title: 向导
icon: shapes
summary: 一组引导步骤：每步按锚点突出界面上的一处并附说明，由引导层逐步呈现，如数字座舱的新手向导
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 向导

一组引导步骤：每步按锚点突出界面上的一处并附说明，由引导层逐步呈现，如数字座舱的新手向导

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "向导",
  "baseKind": "document",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "steps": {
        "minItems": 1,
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "anchor": {
              "type": "string",
              "description": "要突出的锚点名称，如 nav、topbar.me；找不到时跳过这一步"
            },
            "title": {
              "type": "string",
              "description": "步骤标题"
            },
            "body": {
              "description": "说明文字",
              "type": "string"
            },
            "icon": {
              "description": "lucide 图标名，显示在标题前",
              "type": "string"
            },
            "placement": {
              "default": "bottom",
              "type": "string",
              "enum": [
                "top",
                "bottom",
                "left",
                "right"
              ],
              "description": "说明卡片在锚点的哪一侧；放不下时自动翻到对侧"
            },
            "interactive": {
              "default": false,
              "description": "高亮框内的元素可点击，如让用户亲手点一下",
              "type": "boolean"
            }
          },
          "required": [
            "anchor",
            "title"
          ]
        },
        "description": "向导步骤，按顺序逐步突出"
      }
    },
    "required": [
      "steps"
    ]
  },
  "views": [
    "text",
    "source"
  ]
}
```
