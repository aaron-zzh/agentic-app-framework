---
uid: 0193f000-0000-7000-8000-00000000c002
shortCode: nav
kind: document
typeName: 导航
title: 导航区
icon: network
summary: 数字座舱的子文档：导航区的分组与导航项，每项引用一份文档或一条命令
tags: []
views: [nav-preview, text, source]
defaultView: nav-preview
revision: 3
---

# 导航区

数字座舱的子文档：导航区的分组与导航项，每项引用一份文档或一条命令

## 内容

```json content
{
  "title": "数字座舱",
  "groups": [
    {
      "key": "quick",
      "style": "icon",
      "items": [
        {
          "key": "mine",
          "ref": "0193f000-0000-7000-8000-0000000b0009"
        },
        {
          "key": "recent",
          "ref": "0193f000-0000-7000-8000-0000000b0001"
        },
        {
          "key": "favorites",
          "ref": "0193f000-0000-7000-8000-0000000b0002"
        },
        {
          "key": "tags",
          "ref": "0193f000-0000-7000-8000-0000000b0003"
        }
      ]
    },
    {
      "key": "main",
      "style": "section",
      "items": [
        {
          "key": "spaces",
          "ref": "0193f000-0000-7000-8000-0000000c0001"
        },
        {
          "key": "dashboard",
          "ref": "0193f000-0000-7000-8000-000000000007"
        },
        {
          "key": "projects",
          "ref": "0193f000-0000-7000-8000-0000000a0011"
        },
        {
          "key": "me",
          "ref": "0193f000-0000-7000-8000-0000000a0012"
        },
        {
          "key": "apps",
          "ref": "0193f000-0000-7000-8000-0000000b0007"
        }
      ]
    },
    {
      "key": "secondary",
      "style": "section",
      "items": [
        {
          "key": "presentation",
          "ref": "0193f000-0000-7000-8000-0000000a0006"
        },
        {
          "key": "video-edit",
          "ref": "0193f000-0000-7000-8000-0000000a0007"
        },
        {
          "key": "file-manager",
          "ref": "0193f000-0000-7000-8000-0000000a0014"
        },
        {
          "key": "knowledge-map",
          "ref": "0193f000-0000-7000-8000-0000000a0001"
        },
        {
          "key": "fifth-world",
          "ref": "0193f000-0000-7000-8000-0000000a0010"
        },
        {
          "key": "inbox",
          "ref": "0193f000-0000-7000-8000-0000000b0005"
        },
        {
          "key": "contacts",
          "command": "shell.contacts",
          "label": "联系人",
          "icon": "users"
        }
      ]
    },
    {
      "key": "bottom",
      "style": "footer",
      "items": [
        {
          "key": "trash",
          "ref": "0193f000-0000-7000-8000-0000000b0006",
          "open": "board"
        },
        {
          "key": "settings",
          "ref": "0193f000-0000-7000-8000-0000000b0008"
        }
      ]
    }
  ]
}
```
