---
uid: 0193f000-0000-7000-8000-0000000d1004
shortCode: p-record
kind: plugin
typeName: 插件
title: 录制
icon: shapes
summary: 把演示录制成视频：后端逐帧渲染分页画面，混入配音并叠加数字人视频
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 录制

把演示录制成视频：后端逐帧渲染分页画面，混入配音并叠加数字人视频

## 内容

```json content
{
  "key": "presentation.record",
  "modules": [
    "sdoc.presentation-record"
  ],
  "widgets": [
    "sense.avatar"
  ],
  "commands": [
    "presentation.record"
  ],
  "when": "always"
}
```
