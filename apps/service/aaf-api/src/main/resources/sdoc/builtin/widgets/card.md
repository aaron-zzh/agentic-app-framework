---
uid: 0193f000-0000-7000-8000-00000000e003
shortCode: w-card
kind: widget
typeName: 组件
title: 卡片
icon: square
summary: 带标题与徽标的卡片，子组件纵向排列
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 卡片

带标题与徽标的卡片，子组件纵向排列

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.card",
  "tier": "container",
  "renderer": "CardWidget",
  "semantics": [
    "group"
  ],
  "instructions": "把同一主题的几项内容放在一起，用标题说明主题；子组件纵向排列",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "title": {
        "default": "",
        "description": "卡片标题",
        "type": "string"
      },
      "badge": {
        "description": "标题旁的徽标文字，如「示例」",
        "type": "string"
      }
    }
  },
  "actions": {}
}
```
