---
uid: 0193f000-0000-7000-8000-00000000e008
shortCode: w-card-stack
kind: widget
typeName: 组件
title: 卡片堆
icon: square
summary: 把条目列表展示为一叠卡片：拖走或甩出顶部卡片换下一张，点开看详情与「打开」。改编自 Kokonut UI Card Stack（MIT）
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 卡片堆

把条目列表展示为一叠卡片：拖走或甩出顶部卡片换下一张，点开看详情与「打开」。改编自 Kokonut UI Card Stack（MIT）

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.card-stack",
  "tier": "atom",
  "family": "数据",
  "renderer": "CardStackWidget",
  "semantics": [
    "item-list"
  ],
  "instructions": "逐张翻看 2～30 个条目，每项有标题、副标题与说明；适合模块、应用这类需要逐个了解的清单",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "items": {
        "default": [],
        "x-semantic": "item-list",
        "description": "条目：一张卡片一项，顶部卡片可拖走切换，点开看详情",
        "x-fit": {
          "minItems": 2,
          "maxItems": 30
        },
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "key": {
              "type": "string",
              "description": "条目键，列表内唯一"
            },
            "title": {
              "type": "string",
              "description": "标题"
            },
            "subtitle": {
              "description": "副标题",
              "type": "string"
            },
            "description": {
              "description": "说明",
              "type": "string"
            },
            "icon": {
              "description": "lucide 图标名",
              "type": "string"
            },
            "ref": {
              "type": "string",
              "format": "doc-ref",
              "description": "条目引用的文档，点击时打开"
            }
          },
          "required": [
            "key",
            "title"
          ]
        }
      }
    }
  },
  "actions": {
    "open": {
      "description": "详情中点「打开」",
      "value": "条目引用的文档 uid"
    }
  },
  "behaviors": {
    "throw": "拖走或甩出顶部卡片切换到下一张，左右按钮或方向键前后切换",
    "details": "点顶部卡片打开详情，Esc 关闭"
  }
}
```
