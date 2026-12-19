---
uid: 0193f000-0000-7000-8000-00000000d011
shortCode: m-presentation-import
kind: widget
typeName: 模块
title: 导入
icon: shapes
summary: 导入插件的模块（浮层）：收到 doc.import 时打开导入窗口，选文件并排序、上传为平台文件后提交后端导入任务，追加到焦点画板的文档或新建演示、文档；下段列出本人的导入任务
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 导入

导入插件的模块（浮层）：收到 doc.import 时打开导入窗口，选文件并排序、上传为平台文件后提交后端导入任务，追加到焦点画板的文档或新建演示、文档；下段列出本人的导入任务

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.presentation-import",
  "part": "工具箱",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {}
  },
  "commands": [
    "doc.import"
  ]
}
```
