---
uid: 0193f000-0000-7000-8000-00000000f00a
shortCode: t-plugin
kind: type
typeName: 类型
title: 插件
icon: shapes
summary: 打包模块、组件、命令与导入声明，由应用或模板启用，如在线演示的导入、剪辑、录制
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 插件

打包模块、组件、命令与导入声明，由应用或模板启用，如在线演示的导入、剪辑、录制

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "插件",
  "baseKind": "plugin",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "key": {
        "type": "string",
        "description": "插件键，如 doc.import"
      },
      "modules": {
        "default": [],
        "description": "带的模块键",
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "widgets": {
        "default": [],
        "description": "带的组件键",
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "commands": {
        "default": [],
        "description": "提供的命令（宏，执行时展开为核心指令）",
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "importers": {
        "description": "导入插件：各类型开放的格式",
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "description": "可导入的类型短码，如 t-presentation"
            },
            "formats": {
              "type": "array",
              "items": {
                "type": "string",
                "enum": [
                  "pdf",
                  "image",
                  "markdown"
                ]
              },
              "description": "该类型开放的文件格式"
            }
          },
          "required": [
            "type",
            "formats"
          ]
        }
      },
      "when": {
        "default": "always",
        "description": "何时出现：任何模式，或只在编辑模式",
        "type": "string",
        "enum": [
          "always",
          "edit"
        ]
      }
    },
    "required": [
      "key"
    ]
  },
  "views": [
    "text",
    "source"
  ]
}
```
