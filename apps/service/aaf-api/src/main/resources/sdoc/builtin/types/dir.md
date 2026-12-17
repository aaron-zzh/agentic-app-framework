---
uid: 0193f000-0000-7000-8000-00000000f003
shortCode: t-dir
kind: type
typeName: 类型
title: 目录
icon: shapes
summary: 一个查询：打开时在导航二级面板或画板列出结果，如最近、收藏、设置
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 目录

一个查询：打开时在导航二级面板或画板列出结果，如最近、收藏、设置

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "目录",
  "baseKind": "document",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "list": {
        "type": "object",
        "properties": {
          "section": {
            "type": "string",
            "enum": [
              "spaces",
              "mine",
              "recent",
              "tags",
              "favorites",
              "inbox",
              "trash",
              "apps",
              "system"
            ],
            "description": "列出哪个分区"
          }
        },
        "required": [
          "section"
        ]
      },
      "note": {
        "description": "列表上方的说明",
        "type": "string"
      }
    },
    "required": [
      "list"
    ]
  },
  "views": [
    "list",
    "text",
    "source"
  ]
}
```
