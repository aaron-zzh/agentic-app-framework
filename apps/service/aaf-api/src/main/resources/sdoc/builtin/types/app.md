---
uid: 0193f000-0000-7000-8000-00000000f00f
shortCode: t-app
kind: type
typeName: 类型
title: 应用
icon: shapes
summary: 主要用于挂载的智能模板：应用键与入口，适用范围、加入的视图、带的模板、启用的插件与工具，如在线演示、文件管理
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 应用

应用文档的类型，概念见 docs/design/sdoc/domain-model.md「复用与扩展 · 应用」。应用键即文档短码；`app.href` 为空表示即将上线。

## 内容

```json content
{
  "typeName": "应用",
  "baseKind": "template",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "app": {
        "type": "object",
        "description": "应用键与站内入口",
        "properties": {
          "key": { "type": "string", "pattern": "^[a-z0-9-]+$", "description": "应用键，与文档短码一致" },
          "href": { "type": "string", "description": "站内跳转地址；为空表示即将上线" }
        },
        "required": ["key"]
      },
      "scope": {
        "type": "object",
        "description": "适用范围：能处理的种类、类型或语义族",
        "properties": {
          "kinds": { "type": "array", "items": { "type": "string" } },
          "types": { "type": "array", "items": { "type": "string" } },
          "families": { "type": "array", "items": { "type": "string" } }
        }
      },
      "views": { "type": "array", "items": { "type": "string" }, "description": "加入的视图种类" },
      "defaultView": { "type": "string", "description": "默认视图" },
      "templates": {
        "type": "array",
        "description": "带的模板",
        "items": {
          "type": "object",
          "properties": {
            "doc": { "type": "string", "format": "doc-ref", "description": "模板文档 uid" },
            "version": { "type": "integer", "minimum": 1, "description": "固定的版本；不写跟随最新" }
          },
          "required": ["doc"]
        }
      },
      "plugins": {
        "type": "array",
        "description": "启用的插件",
        "items": {
          "type": "object",
          "properties": { "doc": { "type": "string", "format": "doc-ref", "description": "插件文档 uid" } },
          "required": ["doc"]
        }
      },
      "tools": { "type": "array", "items": { "type": "string" }, "description": "提供的工具（命令名）" },
      "flow": { "type": "array", "items": { "type": "string" }, "description": "生成流程的步骤" }
    },
    "required": ["app"]
  },
  "views": ["card", "text", "source"]
}
```
