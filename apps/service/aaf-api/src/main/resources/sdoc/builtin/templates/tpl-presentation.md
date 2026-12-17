---
uid: 0193f000-0000-7000-8000-0000000d1001
shortCode: tpl-presentation
kind: template
typeName: 演示模板
title: 演示模板
icon: layout-template
summary: 在线演示的版式：封面（标题飞入、副标题淡入）、图文（左图缩放、右文飞入）、PDF 页（PDF 原页作背景加字幕）；视图级轨道放数字人，默认淡化转场。由版式函数生成，导入与新建时套用
tags: []
views: [paged, text, source]
defaultView: paged
meta: {"purpose":"可播放的分页演示：封面、图文、PDF 页三个版式，讲稿配音与数字人讲解","category":"presentation","cover":"/assets/images/cover/cover-3.webp","creates":{"title":"未命名演示","kind":"document","typeName":"演示","icon":"presentation","views":["paged","outline","text","source"],"defaultView":"paged"}}
revision: 1
---

# 演示模板

在线演示的版式：封面（标题飞入、副标题淡入）、图文（左图缩放、右文飞入）、PDF 页（PDF 原页作背景加字幕）；视图级轨道放数字人，默认淡化转场。由版式函数生成，导入与新建时套用

## 内容

```json content
{
  "root": "t-root",
  "units": {
    "t-root": {
      "id": "t-root",
      "semantic": "section",
      "data": {
        "title": "演示"
      },
      "children": [
        "t-cover-title",
        "t-cover-subtitle",
        "t-it-image",
        "t-it-text",
        "t-it-voice",
        "t-pdf",
        "t-pdf-voice"
      ]
    },
    "t-cover-title": {
      "id": "t-cover-title",
      "semantic": "heading",
      "data": {
        "text": "标题",
        "level": 1
      },
      "slot": "cover.title"
    },
    "t-cover-subtitle": {
      "id": "t-cover-subtitle",
      "semantic": "text",
      "data": {
        "paragraphs": [
          {
            "text": "副标题"
          }
        ]
      },
      "slot": "cover.subtitle"
    },
    "t-it-image": {
      "id": "t-it-image",
      "semantic": "image",
      "data": {
        "asset": {
          "source": "static",
          "id": "/assets/images/cover/cover-3.webp",
          "hint": {
            "mediaType": "image"
          }
        }
      },
      "slot": "image-text.image"
    },
    "t-it-text": {
      "id": "t-it-text",
      "semantic": "text",
      "data": {
        "paragraphs": [
          {
            "text": "正文"
          }
        ]
      },
      "slot": "image-text.text"
    },
    "t-it-voice": {
      "id": "t-it-voice",
      "semantic": "narration",
      "data": {
        "transcript": "",
        "cues": [],
        "timing": "estimated"
      },
      "slot": "image-text.narration"
    },
    "t-pdf": {
      "id": "t-pdf",
      "semantic": "pdf",
      "data": {
        "asset": {
          "source": "static",
          "id": "/assets/docs/sample.pdf",
          "hint": {
            "mediaType": "document"
          }
        },
        "pageCount": 4,
        "pageSizes": [
          {
            "width": 595,
            "height": 842
          },
          {
            "width": 595,
            "height": 842
          },
          {
            "width": 595,
            "height": 842
          },
          {
            "width": 595,
            "height": 842
          }
        ]
      },
      "slot": "pdf"
    },
    "t-pdf-voice": {
      "id": "t-pdf-voice",
      "semantic": "narration",
      "data": {
        "transcript": "",
        "cues": [],
        "timing": "estimated"
      },
      "slot": "pdf-page.narration"
    }
  },
  "relations": []
}
```

```json layouts
{
  "paged": {
    "design": {
      "width": 1920,
      "height": 1080
    },
    "pages": [
      {
        "id": "layout-cover",
        "background": {
          "kind": "color",
          "color": "#0f172a"
        },
        "duration": {
          "mode": "manual",
          "ms": 4000
        },
        "transition": {
          "preset": "fade",
          "durationMs": 400
        },
        "layers": [
          {
            "id": "layout-cover-l0",
            "name": "背景",
            "nodes": [
              {
                "id": "layout-cover-rain",
                "widget": "rain-glass",
                "frame": {
                  "x": 0,
                  "y": 0,
                  "w": 1920,
                  "h": 1080
                },
                "props": {
                  "src": "/assets/images/cover/cover-3.webp",
                  "rain": 0.6,
                  "fog": "#14181b"
                }
              }
            ]
          },
          {
            "id": "layout-cover-l1",
            "name": "标题",
            "nodes": [
              {
                "id": "layout-cover-title",
                "widget": "text",
                "bind": "t-cover-title",
                "frame": {
                  "x": 160,
                  "y": 380,
                  "w": 1600,
                  "h": 180
                },
                "style": {
                  "font": "heading",
                  "size": 104,
                  "color": "#ffffff",
                  "align": "center"
                },
                "motion": {
                  "enter": {
                    "preset": "fly-in",
                    "start": 0,
                    "durationMs": 700,
                    "params": {
                      "direction": "up"
                    }
                  }
                }
              },
              {
                "id": "layout-cover-subtitle",
                "widget": "text",
                "bind": "t-cover-subtitle",
                "frame": {
                  "x": 260,
                  "y": 600,
                  "w": 1400,
                  "h": 140
                },
                "style": {
                  "size": 48,
                  "color": "#cbd5e1",
                  "align": "center"
                },
                "motion": {
                  "enter": {
                    "preset": "fade-in",
                    "start": 400,
                    "durationMs": 600
                  }
                }
              }
            ]
          }
        ]
      },
      {
        "id": "layout-image-text",
        "background": {
          "kind": "color",
          "color": "#ffffff"
        },
        "duration": {
          "mode": "narration"
        },
        "narration": "t-it-voice",
        "transition": {
          "preset": "push",
          "durationMs": 600,
          "params": {
            "direction": "left"
          }
        },
        "layers": [
          {
            "id": "layout-image-text-l1",
            "name": "内容",
            "nodes": [
              {
                "id": "layout-image-text-image",
                "widget": "image",
                "bind": "t-it-image",
                "frame": {
                  "x": 120,
                  "y": 160,
                  "w": 820,
                  "h": 620
                },
                "style": {
                  "radius": 24
                },
                "motion": {
                  "enter": {
                    "preset": "zoom-in",
                    "start": 0,
                    "durationMs": 700
                  }
                }
              },
              {
                "id": "layout-image-text-text",
                "widget": "text",
                "bind": "t-it-text",
                "frame": {
                  "x": 1020,
                  "y": 200,
                  "w": 780,
                  "h": 600
                },
                "style": {
                  "size": 44,
                  "color": "#0f172a"
                },
                "motion": {
                  "enter": {
                    "preset": "fly-in",
                    "start": 300,
                    "durationMs": 600,
                    "params": {
                      "direction": "right"
                    }
                  }
                }
              }
            ]
          },
          {
            "id": "layout-image-text-caption",
            "name": "字幕",
            "nodes": [
              {
                "id": "layout-image-text-cap",
                "widget": "caption",
                "bind": "t-it-voice",
                "frame": {
                  "x": 160,
                  "y": 900,
                  "w": 1600,
                  "h": 150
                }
              }
            ]
          }
        ]
      },
      {
        "id": "layout-pdf-page",
        "background": {
          "kind": "pdf-page",
          "bind": "t-pdf",
          "page": 1
        },
        "duration": {
          "mode": "narration"
        },
        "narration": "t-pdf-voice",
        "transition": {
          "preset": "fade",
          "durationMs": 400
        },
        "layers": [
          {
            "id": "layout-pdf-page-caption",
            "name": "字幕",
            "nodes": [
              {
                "id": "layout-pdf-page-cap",
                "widget": "caption",
                "bind": "t-pdf-voice",
                "frame": {
                  "x": 160,
                  "y": 900,
                  "w": 1600,
                  "h": 150
                }
              }
            ]
          }
        ]
      }
    ],
    "tracks": [
      {
        "id": "track-avatar",
        "name": "数字人",
        "nodes": [
          {
            "id": "avatar",
            "widget": "avatar",
            "props": {
              "shape": "circle"
            },
            "frame": {
              "x": 1580,
              "y": 560,
              "w": 280,
              "h": 280
            }
          }
        ]
      }
    ]
  }
}
```
