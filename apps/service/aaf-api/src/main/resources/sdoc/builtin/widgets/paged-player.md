---
uid: 0193f000-0000-7000-8000-00000000e106
shortCode: w-paged-player
kind: widget
typeName: 组件
title: 分页播放器
icon: square
summary: 分页视图的渲染器：按时间画页背景、节点、转场、字幕与视图级轨道，带播放控件
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 分页播放器

分页视图的渲染器：按时间画页背景、节点、转场、字幕与视图级轨道，带播放控件

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.paged-player",
  "tier": "composite",
  "renderer": "PagedPlayer",
  "semantics": [],
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "controls": {
        "default": true,
        "description": "显示播放控件；逐帧渲染时关闭",
        "type": "boolean"
      }
    }
  },
  "actions": {
    "play": {
      "description": "播放"
    },
    "pause": {
      "description": "暂停"
    },
    "seek": {
      "description": "跳到某一时刻",
      "value": "全片时间（毫秒）"
    }
  }
}
```
