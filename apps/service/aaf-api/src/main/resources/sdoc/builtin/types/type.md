---
uid: 0193f000-0000-7000-8000-00000000f010
shortCode: t-type
kind: type
typeName: 类型
title: 类型
icon: shapes
summary: 类型文档本身的类型：定义一类文档的基础种类、继承、内容与视图层的结构、字段与允许的视图，如演示、导航、组件
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 类型

类型的类型：所有类型文档都按它校验，它自己也是一份类型文档（类型为自身）。概念见 docs/design/sdoc/domain-model.md「复用与扩展 · 类型」，字段见 docs/design/sdoc/document-tech.md「动态字段」。

- `contentSchema`、`layoutsSchema` 回答「内容层、视图层长什么样」，保存时校验结构；`fields` 回答「这份文档或单元是什么、关于什么」，用于筛选、排序、分组与继承。
- 业务类型的 `contentSchema` 由前端 zod 生成；以后新增的业务类型可直接在本文档格式下声明。

## 内容

```json content
{
  "typeName": "类型",
  "baseKind": "type",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "typeName": { "type": "string", "description": "类型名，实例的 typeName 引用它" },
      "baseKind": {
        "type": "string",
        "enum": ["document", "template", "space", "knowledge", "annotation", "widget", "plugin", "type"],
        "description": "基础种类：实例继承该种类的全部行为"
      },
      "extends": { "type": "string", "description": "父类型名：继承字段、允许的子类型与默认模板" },
      "contentSchema": { "type": "object", "description": "内容层的 JSON Schema" },
      "layoutsSchema": { "type": "object", "description": "视图层的 JSON Schema（视图键 → 视图数据）" },
      "views": { "type": "array", "items": { "type": "string" }, "description": "实例允许的视图种类" },
      "fields": {
        "type": "array",
        "description": "字段定义；声明 indexed 的字段进字段索引",
        "items": {
          "type": "object",
          "properties": {
            "id": { "type": "string", "pattern": "^f_[a-z0-9_]+$", "description": "稳定键，数据按它存" },
            "label": { "type": "string", "description": "显示名" },
            "dataType": { "type": "string", "description": "text、number、time、bool、ref、richtext、list<…>、file" },
            "indexed": { "type": "boolean", "default": false },
            "required": { "type": "boolean", "default": false },
            "multiple": { "type": "boolean", "default": false },
            "refKind": { "type": "string", "description": "ref 字段的目标种类" },
            "min": { "type": "number" },
            "max": { "type": "number" }
          },
          "required": ["id", "label", "dataType"]
        }
      }
    },
    "required": ["typeName", "baseKind", "views"]
  },
  "views": ["text", "source"]
}
```
