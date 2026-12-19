---
uid: 0193f000-0000-7000-8000-0000000d1002
shortCode: p-import
kind: plugin
typeName: 插件
title: 导入
icon: shapes
summary: 把 PDF、图片或 Markdown 导入为新文档或追加到已有文档：先上传为平台文件，再由后端异步解析、组装并保存
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 导入

把 PDF、图片或 Markdown 导入为新文档或追加到已有文档：先上传为平台文件，再由后端异步解析、组装并保存

## 内容

```json content
{
  "key": "doc.import",
  "modules": [
    "sdoc.presentation-import"
  ],
  "widgets": [],
  "commands": [
    "doc.import"
  ],
  "importers": [
    {
      "type": "t-presentation",
      "formats": [
        "pdf",
        "image",
        "markdown"
      ]
    },
    {
      "type": "t-doc",
      "formats": [
        "pdf",
        "image",
        "markdown"
      ]
    }
  ],
  "when": "always"
}
```
