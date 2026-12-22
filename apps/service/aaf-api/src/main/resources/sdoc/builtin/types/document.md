---
uid: 0193f000-0000-7000-8000-00000000f011
shortCode: t-doc
kind: type
typeName: 类型
title: 文档
icon: file-text
summary: 普通文档：不属于任何业务类型的文档默认用它，如欢迎页、开发中提示页
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 文档

普通文档的类型。没有更具体业务类型的文档用它，内容层不限定结构，视图按文档自身声明的 views 选择。

## 内容

```json content
{
  "typeName": "文档",
  "baseKind": "document",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "propertyNames": {
      "type": "string"
    },
    "additionalProperties": {},
    "description": "不限定结构"
  },
  "views": [
    "paged",
    "outline",
    "video",
    "rich-text",
    "text",
    "coming-soon",
    "source"
  ]
}
```
