---
uid: 0193f000-0000-7000-8000-00000000e012
shortCode: w-carousel-cards
kind: widget
typeName: 组件
title: 卡片轨道
icon: square
summary: 一排可甩动的卡片：松手按速度吸附到最近一张，两端回弹，滚动带纵深倾斜（移植自 Kokonut UI Carousel Cards，MIT）；如分页播放器底部的多页预览
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 卡片轨道

横向浏览并选择一组有封面的条目，如演示的页、图片、作品。条目少于 3 个时用普通列表。

- 鼠标拖动或甩动：松手时按速度推算落点，弹簧吸附到最近的卡片，两端有橡皮筋回弹。
- 滚动时卡片带纵深倾斜，转到正中的卡片显示副标题；浏览器不支持滚动驱动动画时显示平面卡片。
- 传入 `active` 时高亮该卡片并转到正中；点卡片发出 `select`。
- 键盘：左右键逐张，Home / End 到两端。
- 封面可以是图片地址；宿主也可直接传画好的封面节点（如分页播放器的页缩略图），那不属于可序列化属性。

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.carousel-cards",
  "tier": "composite",
  "family": "数据",
  "renderer": "CarouselCards",
  "semantics": [
    "item-list"
  ],
  "instructions": "横向浏览并选择一组有封面的条目（页、图片、作品）；条目少于 3 个时用普通列表",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "items": {
        "default": [],
        "description": "卡片",
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "id": {
              "type": "string",
              "description": "卡片 ID"
            },
            "title": {
              "type": "string",
              "description": "标题"
            },
            "subtitle": {
              "description": "副标题：卡片转到正中时显示",
              "type": "string"
            },
            "badge": {
              "description": "封面左上角的标签",
              "type": "string"
            },
            "image": {
              "description": "封面图片地址",
              "type": "string"
            }
          },
          "required": [
            "id",
            "title"
          ]
        }
      },
      "active": {
        "description": "选中的卡片序号：高亮并转到正中",
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "title": {
        "description": "卡片带上方的标题",
        "type": "string"
      },
      "cardWidth": {
        "default": 176,
        "description": "卡片宽（像素）",
        "type": "integer",
        "minimum": 80,
        "maximum": 480
      },
      "aspect": {
        "default": 1.7777777777777777,
        "description": "封面宽高比",
        "type": "number",
        "exclusiveMinimum": 0
      }
    }
  },
  "actions": {
    "select": {
      "description": "选中卡片",
      "value": "卡片序号"
    }
  }
}
```
