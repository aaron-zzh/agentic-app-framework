---
uid: 0193f000-0000-7000-8000-00000000f00c
shortCode: t-doc-template
kind: type
typeName: 类型
title: 文档模板
icon: shapes
summary: 富文本文档的模板：内容层是块，套用时复制进一份新的普通文档；元数据写分类与套用结果，如一页纸项目管理、会议记录
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 文档模板

富文本文档的模板：内容层是块，套用时复制进一份新的普通文档；元数据写分类与套用结果，如一页纸项目管理、会议记录

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "文档模板",
  "baseKind": "template",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "blocks": {
        "type": "array",
        "items": {
          "oneOf": [
            {
              "type": "object",
              "properties": {
                "kind": {
                  "type": "string",
                  "const": "text"
                },
                "id": {
                  "type": "string",
                  "description": "块 ID，文档内唯一"
                },
                "text": {
                  "type": "string",
                  "description": "一段富文本，Markdown（GFM）"
                }
              },
              "required": [
                "kind",
                "id",
                "text"
              ]
            },
            {
              "type": "object",
              "properties": {
                "kind": {
                  "type": "string",
                  "const": "list"
                },
                "id": {
                  "type": "string",
                  "description": "块 ID，文档内唯一"
                },
                "title": {
                  "description": "列表标题",
                  "type": "string"
                },
                "view": {
                  "description": "视图种类，如 card-flip；不写用默认列表",
                  "type": "string"
                },
                "items": {
                  "description": "条目",
                  "type": "array",
                  "items": {
                    "type": "object",
                    "properties": {
                      "key": {
                        "type": "string",
                        "description": "条目键，列表内唯一"
                      },
                      "title": {
                        "type": "string",
                        "description": "标题"
                      },
                      "subtitle": {
                        "description": "副标题",
                        "type": "string"
                      },
                      "description": {
                        "description": "说明",
                        "type": "string"
                      },
                      "icon": {
                        "description": "lucide 图标名",
                        "type": "string"
                      },
                      "ref": {
                        "type": "string",
                        "format": "doc-ref",
                        "description": "条目引用的文档，点击时打开"
                      }
                    },
                    "required": [
                      "key",
                      "title"
                    ]
                  }
                },
                "from": {
                  "description": "取本文档包含的子文档作为条目",
                  "type": "string",
                  "const": "contains"
                }
              },
              "required": [
                "kind",
                "id"
              ]
            },
            {
              "type": "object",
              "properties": {
                "kind": {
                  "type": "string",
                  "const": "page"
                },
                "id": {
                  "type": "string",
                  "description": "块 ID，文档内唯一"
                },
                "title": {
                  "type": "string",
                  "description": "新一页的标题"
                }
              },
              "required": [
                "kind",
                "id",
                "title"
              ]
            }
          ]
        },
        "description": "块：套用后成为新文档的内容"
      }
    },
    "required": [
      "blocks"
    ]
  },
  "views": [
    "rich-text",
    "text",
    "source"
  ]
}
```
