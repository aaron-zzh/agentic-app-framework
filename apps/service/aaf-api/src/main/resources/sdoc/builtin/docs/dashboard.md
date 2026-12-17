---
uid: 0193f000-0000-7000-8000-000000000007
shortCode: dashboard
kind: document
typeName: 仪表盘
title: 仪表盘
icon: layout-dashboard
summary: 统计数据与助理实时状态
tags: []
views: [widgets, text, source]
defaultView: widgets
revision: 1
---

# 仪表盘

统计数据与助理实时状态

## 内容

```json content
{
  "subjects": [
    {
      "value": "数学",
      "label": "数学"
    },
    {
      "value": "物理",
      "label": "物理"
    },
    {
      "value": "语文",
      "label": "语文"
    }
  ]
}
```

```json layouts
{
  "widgets": {
    "widget": "sense.hud",
    "slots": {
      "center": [
        {
          "widget": "aaf.assistant-canvas"
        }
      ],
      "left": [
        {
          "id": "overview",
          "widget": "sense.card",
          "props": {
            "title": "概况"
          },
          "children": [
            {
              "widget": "sense.value",
              "props": {
                "label": "文档（份）",
                "value": {
                  "@path": "/source/myStats/docCount"
                }
              }
            },
            {
              "widget": "sense.value",
              "props": {
                "label": "空间（个）",
                "value": {
                  "@path": "/source/myStats/spaceCount"
                }
              }
            },
            {
              "widget": "sense.value",
              "props": {
                "label": "知识点（个）",
                "value": {
                  "@path": "/source/myStats/knowledgeCount"
                }
              }
            },
            {
              "widget": "sense.value",
              "props": {
                "label": "收藏（份）",
                "value": {
                  "@path": "/source/myStats/favoriteCount"
                }
              }
            },
            {
              "widget": "sense.value",
              "props": {
                "label": "待整理（条）",
                "value": {
                  "@path": "/source/myStats/inboxCount"
                }
              }
            }
          ]
        },
        {
          "widget": "sdoc.learning-week"
        },
        {
          "id": "collab-demo",
          "widget": "sdoc.subject-picker",
          "props": {
            "title": "协作演示",
            "items": {
              "@path": "/content/subjects"
            }
          }
        }
      ],
      "right": [
        {
          "widget": "sdoc.assistant-status",
          "props": {
            "limit": 5
          }
        },
        {
          "widget": "aaf.agent-run-stats"
        }
      ]
    }
  }
}
```
