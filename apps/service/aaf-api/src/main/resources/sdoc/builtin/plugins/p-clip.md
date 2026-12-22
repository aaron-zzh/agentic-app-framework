---
uid: 0193f000-0000-7000-8000-0000000d1003
shortCode: p-clip
kind: plugin
typeName: 插件
title: 剪辑
icon: shapes
summary: 监控区「剪辑」页签的时间线：编辑模式下调页时长与句间停顿、选中页或句在属性区改讲稿与配音；浏览模式下为页缩略图与播放控制
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 剪辑

监控区「剪辑」页签的时间线：编辑模式下调页时长与句间停顿、选中页或句在属性区改讲稿与配音；浏览模式下为页缩略图与播放控制

## 内容

```json content
{
  "key": "presentation.clip",
  "modules": [
    "sdoc.presentation-timeline"
  ],
  "widgets": [],
  "commands": [
    "presentation.set-transcript",
    "presentation.narrate"
  ],
  "when": "edit"
}
```
