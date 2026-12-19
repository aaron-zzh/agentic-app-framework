---
uid: 0193f000-0000-7000-8000-0000000d1004
shortCode: p-record
kind: plugin
typeName: 插件
title: 导出视频
icon: shapes
summary: 把演示导出为讲解视频：后端逐帧渲染分页画面与字幕，混入配音并叠加数字人视频，合成 MP4
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 导出视频

把演示导出为讲解视频：后端逐帧渲染分页画面与字幕，混入配音并叠加数字人视频，合成 MP4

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
