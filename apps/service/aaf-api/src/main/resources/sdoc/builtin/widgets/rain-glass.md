---
uid: 0193f000-0000-7000-8000-00000000e107
shortCode: w-rain-glass
kind: widget
typeName: 组件
title: 雨窗背景
icon: square
summary: 隔着下雨的玻璃看一张图：水滴聚拢流下、折射景物，拖动擦去雾气（移植自 Kokonut UI，MIT）；实时特效，录制时需换成按时间求值的版本
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 雨窗背景

隔着下雨的玻璃看一张图：水滴聚拢流下、折射景物，拖动擦去雾气（移植自 Kokonut UI，MIT）；实时特效，录制时需换成按时间求值的版本

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.rain-glass",
  "tier": "atom",
  "family": "背景",
  "renderer": "RainGlass",
  "semantics": [],
  "instructions": "作页面或区域的背景，铺满父元素；src 为窗外的景（同源或带 CORS 的图片）",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "src": {
        "type": "string",
        "description": "窗外的景：图片地址，须同源或带 CORS 头（WebGL 要读像素）"
      },
      "rain": {
        "default": 0.6,
        "description": "雨量：0 为零星几滴，1 为大雨",
        "type": "number",
        "minimum": 0,
        "maximum": 1
      },
      "fog": {
        "default": "#14181b",
        "description": "玻璃上雾气的颜色，任意 CSS 颜色",
        "type": "string"
      },
      "interactive": {
        "default": true,
        "description": "拖动是否擦去雾气与水滴",
        "type": "boolean"
      }
    },
    "required": [
      "src"
    ]
  },
  "actions": {}
}
```
