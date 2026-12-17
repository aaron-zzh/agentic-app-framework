---
uid: 0193f000-0000-7000-8000-00000000e102
shortCode: w-text
kind: widget
typeName: 组件
title: 文字
icon: square
summary: 标题或段落，按节点样式排版，不随时间重排
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 文字

标题或段落，按节点样式排版，不随时间重排

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.text",
  "tier": "atom",
  "family": "文本",
  "renderer": "TextNode",
  "semantics": [
    "heading",
    "text"
  ],
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {},
    "description": "文字的样式在节点的 style 中"
  },
  "actions": {}
}
```
