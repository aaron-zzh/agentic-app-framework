---
uid: 0193f000-0000-7000-8000-00000000e104
shortCode: w-caption
kind: widget
typeName: 组件
title: 字幕
icon: square
summary: 按配音单元的句子时间显示当前句
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 字幕

按配音单元的句子时间显示当前句

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.caption",
  "tier": "atom",
  "family": "媒体",
  "renderer": "CaptionNode",
  "semantics": [
    "narration"
  ],
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {},
    "description": "字幕样式由模板的节点 style 决定"
  },
  "actions": {}
}
```
