---
uid: 0193f000-0000-7000-8000-00000000d012
shortCode: m-presentation-timeline
kind: widget
typeName: 模块
title: 时间线面板
icon: shapes
summary: 剪辑插件的模块：演示在编辑模式下显示于播放器下方，按页排列时间条与句子；选中一页可改讲稿、按句配音
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 时间线面板

剪辑插件的模块：演示在编辑模式下显示于播放器下方，按页排列时间条与句子；选中一页可改讲稿、按句配音

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.presentation-timeline",
  "part": "工作区",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {}
  },
  "commands": [
    "presentation.set-transcript",
    "presentation.narrate"
  ]
}
```
