---
uid: 0193f000-0000-7000-8000-0000000d1003
shortCode: p-clip
kind: plugin
typeName: 插件
title: 剪辑
icon: shapes
summary: 编辑模式下的时间线面板：按页排列时间条与句子，改讲稿、按句配音
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 剪辑

编辑模式下的时间线面板：按页排列时间条与句子，改讲稿、按句配音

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
