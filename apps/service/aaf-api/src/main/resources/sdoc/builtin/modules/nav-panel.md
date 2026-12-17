---
uid: 0193f000-0000-7000-8000-00000000d003
shortCode: m-nav-panel
kind: widget
typeName: 模块
title: 导航二级面板
icon: shapes
summary: 导航区的子槽：从导航右侧弹出的滚动列表，一次显示五项、弧形排列、中间抬高，每项是不透明的无边框卡片；渲染所选目录文档（按其查询列出文档），点击打开到焦点画板
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 导航二级面板

导航区的子槽：从导航右侧弹出的滚动列表，一次显示五项、弧形排列、中间抬高，每项是不透明的无边框卡片；渲染所选目录文档（按其查询列出文档），点击打开到焦点画板

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.nav-panel",
  "part": "导航区",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {}
  },
  "reads": [
    "目录"
  ]
}
```
