---
uid: 0193f000-0000-7000-8000-00000000d000
shortCode: m-shell
kind: widget
typeName: 模块
title: 外壳
icon: shapes
summary: 数字座舱的一级结构：插槽与分区由代码固定（导航区含顶栏、导航、弹出的导航二级面板；主区域；右栏；底栏；浮层），挂什么模块与区域大小由应用结构文档决定
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 外壳

数字座舱的一级结构：插槽与分区由代码固定（导航区含顶栏、导航、弹出的导航二级面板；主区域；右栏；底栏；浮层），挂什么模块与区域大小由应用结构文档决定

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.shell",
  "part": "外壳",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "slots": {
        "type": "object",
        "propertyNames": {
          "type": "string"
        },
        "additionalProperties": {
          "type": "array",
          "items": {}
        },
        "description": "各插槽按顺序挂载的模块节点"
      },
      "regions": {
        "description": "右栏、底栏的默认大小与范围",
        "type": "object",
        "propertyNames": {
          "type": "string"
        },
        "additionalProperties": {}
      }
    },
    "required": [
      "slots"
    ]
  }
}
```
