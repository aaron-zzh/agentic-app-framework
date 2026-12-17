---
uid: 0193f000-0000-7000-8000-00000000e109
shortCode: w-lightbox-grid
kind: widget
typeName: 组件
title: 灯箱图集
icon: square
summary: 图片网格，点缩略图从格子飞出放大成全屏查看，左右切换，向下拖或 Esc 飞回（移植自 Kokonut UI Lightbox Grid，MIT）
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 灯箱图集

图片网格，点缩略图从格子飞出放大成全屏查看，左右切换，向下拖或 Esc 飞回（移植自 Kokonut UI Lightbox Grid，MIT）

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.lightbox-grid",
  "tier": "composite",
  "family": "媒体",
  "renderer": "LightboxGrid",
  "semantics": [
    "image"
  ],
  "instructions": "呈现一组图片并可逐张放大查看；分页视图中绑定含 image 子单元的 section",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "images": {
        "default": [],
        "description": "图片：第一张占两行两列",
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "src": {
              "type": "string",
              "description": "图片地址"
            },
            "alt": {
              "type": "string",
              "description": "替代文字"
            },
            "width": {
              "type": "number",
              "exclusiveMinimum": 0,
              "description": "原始宽度"
            },
            "height": {
              "type": "number",
              "exclusiveMinimum": 0,
              "description": "原始高度"
            },
            "caption": {
              "description": "查看时显示在下方的说明",
              "type": "string"
            }
          },
          "required": [
            "src",
            "alt",
            "width",
            "height"
          ]
        }
      }
    }
  },
  "actions": {}
}
```
