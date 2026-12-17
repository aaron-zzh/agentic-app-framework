---
uid: 0193f000-0000-7000-8000-00000000f001
shortCode: t-struct
kind: type
typeName: 类型
title: 应用结构
icon: shapes
summary: 描述一个外壳：各插槽挂载的模块与可调整区域的大小，如数字座舱
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 应用结构

描述一个外壳：各插槽挂载的模块与可调整区域的大小，如数字座舱

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "应用结构",
  "baseKind": "template",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "slots": {
        "type": "object",
        "propertyNames": {
          "type": "string",
          "enum": [
            "topbar",
            "nav",
            "navPanel",
            "main",
            "aside",
            "panel",
            "overlay"
          ]
        },
        "additionalProperties": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "id": {
                "type": "string",
                "description": "节点 ID，在结构文档内唯一"
              },
              "module": {
                "type": "string",
                "description": "模块键，对应模块定义文档与注册的实现"
              },
              "props": {
                "description": "注入模块的属性，按模块定义的 props schema 解释",
                "type": "object",
                "propertyNames": {
                  "type": "string"
                },
                "additionalProperties": {}
              }
            },
            "required": [
              "id",
              "module"
            ]
          }
        },
        "description": "各插槽按顺序挂载的模块"
      },
      "regions": {
        "description": "可调整区域的默认大小与范围；未写的区域用外壳默认值",
        "type": "object",
        "propertyNames": {
          "type": "string",
          "enum": [
            "aside",
            "panel"
          ]
        },
        "additionalProperties": {
          "type": "object",
          "properties": {
            "defaultSize": {
              "type": "string",
              "description": "默认大小"
            },
            "minSize": {
              "type": "string",
              "description": "最小"
            },
            "maxSize": {
              "type": "string",
              "description": "最大"
            }
          },
          "required": [
            "defaultSize",
            "minSize",
            "maxSize"
          ]
        }
      }
    },
    "required": [
      "slots"
    ]
  },
  "views": [
    "text",
    "source"
  ]
}
```
