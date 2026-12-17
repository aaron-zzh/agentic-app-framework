---
uid: 0193f000-0000-7000-8000-00000000f002
shortCode: t-nav
kind: type
typeName: 类型
title: 导航
icon: shapes
summary: 导航区的数据：品牌标题与分组，每个导航项引用一份文档或一条命令，如数字座舱的导航区
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 导航

导航区的数据：品牌标题与分组，每个导航项引用一份文档或一条命令，如数字座舱的导航区

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "导航",
  "baseKind": "document",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "title": {
        "type": "string",
        "description": "品牌旁的标题"
      },
      "groups": {
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "key": {
              "type": "string",
              "description": "分组键"
            },
            "style": {
              "type": "string",
              "enum": [
                "icon",
                "section",
                "footer"
              ],
              "description": "icon 只显示图标（品牌下方一行），section 为分组项，footer 固定在底部"
            },
            "items": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "key": {
                    "type": "string",
                    "description": "导航项键，组内唯一"
                  },
                  "ref": {
                    "type": "string",
                    "format": "doc-ref",
                    "description": "引用的文档"
                  },
                  "command": {
                    "description": "命令名，如 shell.contacts",
                    "type": "string"
                  },
                  "label": {
                    "description": "名称；不写取被引文档的标题",
                    "type": "string"
                  },
                  "icon": {
                    "description": "lucide 图标名；不写取被引文档的图标",
                    "type": "string"
                  },
                  "open": {
                    "description": "打开方式：panel 在导航二级面板列出（目录默认），board 在焦点画板打开；不写时按类型决定",
                    "type": "string",
                    "enum": [
                      "panel",
                      "board"
                    ]
                  }
                },
                "required": [
                  "key"
                ]
              },
              "description": "导航项"
            }
          },
          "required": [
            "key",
            "style",
            "items"
          ]
        },
        "description": "分组，按顺序渲染；footer 组固定在底部"
      }
    },
    "required": [
      "title",
      "groups"
    ]
  },
  "views": [
    "nav-preview",
    "text",
    "source"
  ]
}
```
