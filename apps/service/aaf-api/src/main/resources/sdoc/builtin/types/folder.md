---
uid: 0193f000-0000-7000-8000-00000000f005
shortCode: t-folder
kind: type
typeName: 类型
title: 文件夹
icon: shapes
summary: 一组文档：子文档由包含关系 contains 列出；内容层可选，只放块（说明、列表、分页），如空间、类型文档
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 文件夹

一组文档：子文档由包含关系 contains 列出；内容层可选，只放块（说明、列表、分页），如空间、类型文档

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "文件夹",
  "baseKind": "space",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "description": "文件夹的子文档由包含关系 contains 列出；内容层只放块",
    "type": "object",
    "properties": {
      "blocks": {
        "description": "块：说明文字、列表（可标视图种类）、分页符",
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
        }
      }
    }
  },
  "views": [
    "text",
    "rich-text",
    "card-flip",
    "card-stack",
    "template-gallery",
    "source"
  ]
}
```
