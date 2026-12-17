---
uid: 0193f000-0000-7000-8000-00000000e007
shortCode: w-card-flip
kind: widget
typeName: 组件
title: 翻转卡片
icon: square
summary: 把条目列表展示为一组可拖动翻面的卡片：正面图标、标题、副标题，背面说明与打开按钮。改编自 Kokonut UI Card Flip（MIT）
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 翻转卡片

把条目列表展示为一组可拖动翻面的卡片：正面图标、标题、副标题，背面说明与打开按钮。改编自 Kokonut UI Card Flip（MIT）

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.card-flip",
  "tier": "atom",
  "family": "数据",
  "renderer": "CardFlipWidget",
  "semantics": [
    "item-list"
  ],
  "instructions": "浏览 1～24 个条目，每项有标题与一句说明；适合类型、组件、应用这类概览；条目更多时用列表或分页",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "items": {
        "default": [],
        "x-semantic": "item-list",
        "description": "条目：正面显示图标、标题与副标题，背面显示说明",
        "x-fit": {
          "minItems": 1,
          "maxItems": 24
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
      "description": "点击背面的「打开」",
      "value": "条目引用的文档 uid"
    }
  }
}
```
