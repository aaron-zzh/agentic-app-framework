---
uid: 0193f000-0000-7000-8000-00000000e105
shortCode: w-avatar
kind: widget
typeName: 组件
title: 数字人
icon: square
summary: 圆形的数字人画面：预览时为静态的形象头像；录制时由后端叠加数字人视频
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 数字人

圆形的数字人画面：预览时为静态的形象头像；录制时由后端叠加数字人视频

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.avatar",
  "tier": "atom",
  "family": "媒体",
  "renderer": "AvatarNode",
  "semantics": [
    "avatar"
  ],
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "shape": {
        "default": "circle",
        "description": "画面形状",
        "type": "string",
        "const": "circle"
      },
      "digitalHumanId": {
        "description": "数字人；不写时用当前助理关联的数字人",
        "type": "string"
      }
    }
  },
  "actions": {}
}
```
