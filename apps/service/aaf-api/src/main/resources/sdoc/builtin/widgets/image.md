---
uid: 0193f000-0000-7000-8000-00000000e103
shortCode: w-image
kind: widget
typeName: 组件
title: 图片
icon: square
summary: 等比放入框内的图片
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 图片

等比放入框内的图片

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.image",
  "tier": "atom",
  "family": "媒体",
  "renderer": "ImageNode",
  "semantics": [
    "image"
  ],
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "fit": {
        "default": "contain",
        "description": "等比放入或铺满",
        "type": "string",
        "enum": [
          "contain",
          "cover"
        ]
      }
    }
  },
  "actions": {}
}
```
