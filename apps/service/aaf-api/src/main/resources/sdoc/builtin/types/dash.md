---
uid: 0193f000-0000-7000-8000-00000000f004
shortCode: t-dash
kind: type
typeName: 类型
title: 仪表盘
icon: shapes
summary: 由组件树组成的看板：内容层放组件绑定的数据，视图层 widgets 放组件树
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 仪表盘

由组件树组成的看板：内容层放组件绑定的数据，视图层 widgets 放组件树

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "仪表盘",
  "baseKind": "document",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "propertyNames": {
      "type": "string"
    },
    "additionalProperties": {},
    "description": "组件树经 /content 绑定的数据"
  },
  "views": [
    "widgets",
    "text",
    "source"
  ],
  "layoutsSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "widgets": {
        "description": "组件树"
      }
    },
    "required": [
      "widgets"
    ]
  }
}
```
