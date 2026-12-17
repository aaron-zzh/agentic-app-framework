---
uid: 0193f000-0000-7000-8000-00000000f00a
shortCode: t-plugin
kind: type
typeName: 类型
title: 插件
icon: shapes
summary: 打包模块、组件、命令与读取器，由应用或模板启用，如在线演示的导入、剪辑、录制
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 插件

打包模块、组件、命令与读取器，由应用或模板启用，如在线演示的导入、剪辑、录制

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
        "description": "插件键，如 presentation.import"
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
      "readers": {
        "description": "导入插件：支持的格式",
        "type": "array",
        "items": {
          "type": "string"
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
