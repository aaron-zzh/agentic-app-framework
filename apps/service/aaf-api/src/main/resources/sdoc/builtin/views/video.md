---
uid: 0193f000-0000-7000-8000-0000000d1009
shortCode: v-video
kind: widget
typeName: 视图
title: 视频视图
icon: layout-template
summary: 自动投影：播放文档里的视频（内容中的视频单元与演示导出的成片），播完接下一个，本文档播完切到系列中的下一份；专栏与刷视频两种看法；不存布局
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 视频视图

自动投影：播放文档里的视频（内容中的视频单元与演示导出的成片），播完接下一个，本文档播完切到系列中的下一份；专栏与刷视频两种看法；不存布局

- 专栏（默认）：播放器 + 侧栏，侧栏列出本文档的视频与所在系列（上一篇、下一篇、全部）；导出成片有每页起点时在进度条上显示章节刻度。
- 刷视频：全高竖排，上滑、滚轮或 ↑↓ 键切到上一个或下一个视频（可跨文档），预加载下一条。
- 连播、模式、倍速是界面偏好，存在本地，不写进文档。

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "video",
  "category": "projected",
  "renderer": "VideoView",
  "timeline": false,
  "widgets": [],
  "gestures": {
    "swipe-left": "video.next",
    "swipe-right": "video.prev",
    "open-palm": "video.toggle-play"
  }
}
```
