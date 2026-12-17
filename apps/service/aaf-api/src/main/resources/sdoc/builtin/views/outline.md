---
uid: 0193f000-0000-7000-8000-0000000d1006
shortCode: v-outline
kind: widget
typeName: 视图
title: 大纲视图
icon: layout-template
summary: 自动投影：按内容单元树列出章节与页，演示中显示每页讲稿的状态；不存布局
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 大纲视图

自动投影：按内容单元树列出章节与页，演示中显示每页讲稿的状态；不存布局

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "outline",
  "category": "projected",
  "renderer": "PresentationOutlineView",
  "timeline": false,
  "widgets": []
}
```
