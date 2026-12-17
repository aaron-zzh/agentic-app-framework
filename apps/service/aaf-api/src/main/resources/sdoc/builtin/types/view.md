---
uid: 0193f000-0000-7000-8000-00000000f00b
shortCode: t-view
kind: type
typeName: 类型
title: 视图
icon: shapes
summary: 视图种类的定义：类别、渲染器、是否有时间线、可用组件与视图数据的 schema；不存任何文档的视图数据
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 视图

视图种类的定义：类别、渲染器、是否有时间线、可用组件与视图数据的 schema；不存任何文档的视图数据

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "视图",
  "baseKind": "widget",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "key": {
        "type": "string",
        "description": "视图种类键，如 paged"
      },
      "category": {
        "type": "string",
        "enum": [
          "projected",
          "composed"
        ],
        "description": "自动投影或编排"
      },
      "renderer": {
        "type": "string",
        "description": "渲染器键：由代码注册，如 sense.paged-player"
      },
      "timeline": {
        "type": "boolean",
        "description": "是否有时间线（可播放、可逐帧渲染）"
      },
      "widgets": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "可用的组件键"
      },
      "layoutSchema": {
        "description": "视图数据的 JSON Schema（编排视图）"
      },
      "defaults": {
        "description": "默认设置，如设计尺寸",
        "type": "object",
        "propertyNames": {
          "type": "string"
        },
        "additionalProperties": {}
      },
      "gestures": {
        "description": "手势 → 指令：手势控制工具识别到的手势按此转成指令交给视图，未列出的手势画板不接受；如 swipe-left → paged.next",
        "type": "object",
        "propertyNames": {
          "type": "string"
        },
        "additionalProperties": {
          "type": "string"
        }
      }
    },
    "required": [
      "key",
      "category",
      "renderer",
      "timeline",
      "widgets"
    ]
  },
  "views": [
    "text",
    "source"
  ]
}
```
