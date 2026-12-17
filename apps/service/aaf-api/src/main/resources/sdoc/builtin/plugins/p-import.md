---
uid: 0193f000-0000-7000-8000-0000000d1002
shortCode: p-import
kind: plugin
typeName: 插件
title: 导入
icon: shapes
summary: 把 PDF、图片或 Markdown 导入为演示：先上传为平台文件，再按格式选读取器生成内容单元并套用演示模板版式
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 导入

把 PDF、图片或 Markdown 导入为演示：先上传为平台文件，再按格式选读取器生成内容单元并套用演示模板版式

## 内容

```json content
{
  "key": "presentation.import",
  "modules": [
    "sdoc.presentation-import"
  ],
  "widgets": [],
  "commands": [
    "presentation.import"
  ],
  "readers": [
    "pdf",
    "image",
    "markdown"
  ],
  "when": "always"
}
```
