---
uid: 0193f000-0000-7000-8000-0000000a0006
shortCode: presentation
kind: template
typeName: 应用
title: 在线演示
icon: presentation
summary: 分页演示：导入课件、讲稿配音、数字人讲解与录制成视频
tags: []
views: [presentation-home, card, text]
defaultView: presentation-home
revision: 1
---

# 在线演示

把 PDF、图片或 Markdown 导入为分页演示，配上讲稿与配音，由数字人讲解，最后录制成视频。

- 适用类型：演示。打开应用进入首页视图 `presentation-home`（导入文件、空白新建、从模板新建、我的演示）。
- 演示文档用分页视图 `paged` 播放，大纲视图 `outline` 查看每页讲稿状态。
- 带一份演示模板（版式：封面、PDF 页、图片页、标题页等），新导入的演示套用它的版式。
- 启用三个插件：导入（上传 → 读取 → 组装 → 保存）、剪辑（时间线、改讲稿、按句配音）、录制（后端合成视频，待接入）。
- 设计见 docs/design/sdoc/presentation.md。

## 内容

```json content
{
  "app": {
    "key": "presentation",
    "href": "/sdoc/presentation"
  },
  "scope": {
    "types": [
      "演示"
    ]
  },
  "views": [
    "paged",
    "outline"
  ],
  "defaultView": "paged",
  "templates": [
    {
      "doc": "0193f000-0000-7000-8000-0000000d1001",
      "version": 1
    }
  ],
  "plugins": [
    {
      "doc": "0193f000-0000-7000-8000-0000000d1002"
    },
    {
      "doc": "0193f000-0000-7000-8000-0000000d1003"
    },
    {
      "doc": "0193f000-0000-7000-8000-0000000d1004"
    }
  ],
  "tools": [
    "presentation.import",
    "presentation.play",
    "presentation.narrate",
    "presentation.record"
  ],
  "flow": [
    "import",
    "apply-template",
    "narrate"
  ]
}
```
