---
uid: 0193f000-0000-7000-8000-00000000d012
shortCode: m-presentation-timeline
kind: widget
typeName: 模块
title: 时间线
icon: shapes
summary: 剪辑插件的模块：演示的时间线，挂在监控区「剪辑」页签；编辑模式下按页、讲稿、配音（及开启时的数字人）轨道调时长与停顿，浏览模式下为页缩略图与播放控制
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 时间线

剪辑插件的模块：演示的时间线，挂在监控区「剪辑」页签；编辑模式下按页、讲稿、配音（及开启时的数字人）轨道调时长与停顿，浏览模式下为页缩略图与播放控制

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
