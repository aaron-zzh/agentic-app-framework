---
uid: 0193f000-0000-7000-8000-0000000d1007
shortCode: sample-presentation
kind: document
typeName: 演示
title: 示例演示
icon: presentation
summary: 在线演示的示例：封面、图文、两页三维渲染、一页图集与示例 PDF 4 页，每页一段讲稿，可直接播放与配音
tags: [示例]
views: [paged, outline, text, source]
defaultView: paged
revision: 1
---

# 示例演示

在线演示的示例：封面、图文、两页三维渲染、一页图集与示例 PDF 4 页，每页一段讲稿，可直接播放与配音

## 内容

```json content
{
  "root": "s-root",
  "units": {
    "s-root": {
      "id": "s-root",
      "semantic": "section",
      "data": {
        "title": "示例演示"
      },
      "children": [
        "s-cover",
        "s-intro",
        "s-3d-boxes",
        "s-3d-birds",
        "s-gallery",
        "s-pdf",
        "s-p1",
        "s-p2",
        "s-p3",
        "s-p4"
      ]
    },
    "s-cover": {
      "id": "s-cover",
      "semantic": "section",
      "data": {
        "title": "封面"
      },
      "children": [
        "s-title",
        "s-subtitle"
      ]
    },
    "s-title": {
      "id": "s-title",
      "semantic": "heading",
      "data": {
        "text": "示例演示",
        "level": 1
      },
      "slot": "cover.title"
    },
    "s-subtitle": {
      "id": "s-subtitle",
      "semantic": "text",
      "data": {
        "paragraphs": [
          {
            "text": "在线演示 · 导入课件、讲稿配音与数字人讲解"
          }
        ]
      },
      "slot": "cover.subtitle"
    },
    "s-intro": {
      "id": "s-intro",
      "semantic": "section",
      "data": {
        "title": "关于在线演示"
      },
      "children": [
        "s-intro-image",
        "s-intro-text",
        "s-intro-voice"
      ]
    },
    "s-intro-image": {
      "id": "s-intro-image",
      "semantic": "image",
      "data": {
        "asset": {
          "source": "static",
          "id": "/assets/images/cover/cover-3.webp",
          "hint": {
            "mediaType": "image"
          }
        },
        "alt": "示意图"
      },
      "slot": "image-text.image"
    },
    "s-intro-text": {
      "id": "s-intro-text",
      "semantic": "text",
      "data": {
        "paragraphs": [
          {
            "text": "在线演示把课件变成可播放的分页演示："
          },
          {
            "text": "换页动画与内容入场动效",
            "level": 1
          },
          {
            "text": "讲稿按句生成字幕与配音",
            "level": 1
          },
          {
            "text": "数字人讲解，录制成视频",
            "level": 1
          }
        ]
      },
      "slot": "image-text.text"
    },
    "s-intro-voice": {
      "id": "s-intro-voice",
      "semantic": "narration",
      "data": {
        "transcript": "在线演示把课件变成可播放的分页演示。图片和文字按设定的动效依次出现。接下来是两页三维渲染和一页图集，然后是示例 PDF 的四页。",
        "cues": [
          {
            "id": "s-intro-voice-c1",
            "text": "在线演示把课件变成可播放的分页演示。",
            "startMs": 0,
            "endMs": 4500
          },
          {
            "id": "s-intro-voice-c2",
            "text": "图片和文字按设定的动效依次出现。",
            "startMs": 4500,
            "endMs": 8500
          },
          {
            "id": "s-intro-voice-c3",
            "text": "接下来是两页三维渲染和一页图集，然后是示例 PDF 的四页。",
            "startMs": 8500,
            "endMs": 16000
          }
        ],
        "timing": "estimated"
      },
      "slot": "image-text.narration"
    },
    "s-3d-boxes": {
      "id": "s-3d-boxes",
      "semantic": "section",
      "data": {
        "title": "三维渲染：旋转方块"
      },
      "children": [
        "s-3d-boxes-title",
        "s-3d-boxes-voice"
      ]
    },
    "s-3d-boxes-title": {
      "id": "s-3d-boxes-title",
      "semantic": "heading",
      "data": {
        "text": "三维渲染：旋转方块",
        "level": 2
      }
    },
    "s-3d-boxes-voice": {
      "id": "s-3d-boxes-voice",
      "semantic": "narration",
      "data": {
        "transcript": "页面里也可以放三维场景。四个方块一直在旋转。鼠标移上去会变色，点一下会放大。拖动画面可以换个角度看。",
        "cues": [
          {
            "id": "s-3d-boxes-voice-c1",
            "text": "页面里也可以放三维场景。",
            "startMs": 0,
            "endMs": 3000
          },
          {
            "id": "s-3d-boxes-voice-c2",
            "text": "四个方块一直在旋转。",
            "startMs": 3000,
            "endMs": 5500
          },
          {
            "id": "s-3d-boxes-voice-c3",
            "text": "鼠标移上去会变色，点一下会放大。",
            "startMs": 5500,
            "endMs": 9500
          },
          {
            "id": "s-3d-boxes-voice-c4",
            "text": "拖动画面可以换个角度看。",
            "startMs": 9500,
            "endMs": 12500
          }
        ],
        "timing": "estimated"
      }
    },
    "s-3d-birds": {
      "id": "s-3d-birds",
      "semantic": "section",
      "data": {
        "title": "三维渲染：飞鸟"
      },
      "children": [
        "s-3d-birds-title",
        "s-3d-birds-voice"
      ]
    },
    "s-3d-birds-title": {
      "id": "s-3d-birds-title",
      "semantic": "heading",
      "data": {
        "text": "三维渲染：飞鸟",
        "level": 2
      }
    },
    "s-3d-birds-voice": {
      "id": "s-3d-birds-voice",
      "semantic": "narration",
      "data": {
        "transcript": "这一页加载了三种鸟的模型。每只鸟都在播放振翅动画，并绕着中心飞。滚动鼠标可以拉近或拉远。",
        "cues": [
          {
            "id": "s-3d-birds-voice-c1",
            "text": "这一页加载了三种鸟的模型。",
            "startMs": 0,
            "endMs": 3250
          },
          {
            "id": "s-3d-birds-voice-c2",
            "text": "每只鸟都在播放振翅动画，并绕着中心飞。",
            "startMs": 3250,
            "endMs": 8000
          },
          {
            "id": "s-3d-birds-voice-c3",
            "text": "滚动鼠标可以拉近或拉远。",
            "startMs": 8000,
            "endMs": 11000
          }
        ],
        "timing": "estimated"
      }
    },
    "s-gallery": {
      "id": "s-gallery",
      "semantic": "section",
      "data": {
        "title": "图像渲染：灯箱图集"
      },
      "children": [
        "s-gallery-title",
        "s-gallery-images",
        "s-gallery-voice"
      ]
    },
    "s-gallery-title": {
      "id": "s-gallery-title",
      "semantic": "heading",
      "data": {
        "text": "图像渲染：灯箱图集",
        "level": 2
      }
    },
    "s-gallery-images": {
      "id": "s-gallery-images",
      "semantic": "section",
      "data": {
        "title": "图集"
      },
      "children": [
        "s-gallery-1",
        "s-gallery-2",
        "s-gallery-3",
        "s-gallery-4",
        "s-gallery-5",
        "s-gallery-6"
      ]
    },
    "s-gallery-1": {
      "id": "s-gallery-1",
      "semantic": "image",
      "data": {
        "asset": {
          "source": "static",
          "id": "/assets/images/cover/cover-2.webp",
          "hint": {
            "mediaType": "image"
          }
        },
        "alt": "封面图 2"
      }
    },
    "s-gallery-2": {
      "id": "s-gallery-2",
      "semantic": "image",
      "data": {
        "asset": {
          "source": "static",
          "id": "/assets/images/cover/cover-3.webp",
          "hint": {
            "mediaType": "image"
          }
        },
        "alt": "封面图 3"
      }
    },
    "s-gallery-3": {
      "id": "s-gallery-3",
      "semantic": "image",
      "data": {
        "asset": {
          "source": "static",
          "id": "/assets/images/cover/cover-4.webp",
          "hint": {
            "mediaType": "image"
          }
        },
        "alt": "封面图 4"
      }
    },
    "s-gallery-4": {
      "id": "s-gallery-4",
      "semantic": "image",
      "data": {
        "asset": {
          "source": "static",
          "id": "/assets/images/cover/cover-6.webp",
          "hint": {
            "mediaType": "image"
          }
        },
        "alt": "封面图 6"
      }
    },
    "s-gallery-5": {
      "id": "s-gallery-5",
      "semantic": "image",
      "data": {
        "asset": {
          "source": "static",
          "id": "/assets/images/cover/cover-7.webp",
          "hint": {
            "mediaType": "image"
          }
        },
        "alt": "封面图 7"
      }
    },
    "s-gallery-6": {
      "id": "s-gallery-6",
      "semantic": "image",
      "data": {
        "asset": {
          "source": "static",
          "id": "/assets/images/cover/cover-9.webp",
          "hint": {
            "mediaType": "image"
          }
        },
        "alt": "封面图 9"
      }
    },
    "s-gallery-voice": {
      "id": "s-gallery-voice",
      "semantic": "narration",
      "data": {
        "transcript": "图片也可以排成图集。点任意一张，它会从格子里飞出来放大。左右切换图片，向下拖或按 Esc 就飞回原处。",
        "cues": [
          {
            "id": "s-gallery-voice-c1",
            "text": "图片也可以排成图集。",
            "startMs": 0,
            "endMs": 2500
          },
          {
            "id": "s-gallery-voice-c2",
            "text": "点任意一张，它会从格子里飞出来放大。",
            "startMs": 2500,
            "endMs": 7000
          },
          {
            "id": "s-gallery-voice-c3",
            "text": "左右切换图片，向下拖或按 Esc 就飞回原处。",
            "startMs": 7000,
            "endMs": 12750
          }
        ],
        "timing": "estimated"
      }
    },
    "s-pdf": {
      "id": "s-pdf",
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
    "s-p1": {
      "id": "s-p1",
      "semantic": "section",
      "data": {
        "title": "第 1 页"
      },
      "children": [
        "s-p1-voice"
      ]
    },
    "s-p1-voice": {
      "id": "s-p1-voice",
      "semantic": "narration",
      "data": {
        "transcript": "这是一份示例文档，用来演示在线演示的播放效果。每一页都以 PDF 原页作为背景。字幕按句显示，右下角的数字人随讲稿表现在讲。",
        "cues": [
          {
            "id": "s-p1-voice-c1",
            "text": "这是一份示例文档，用来演示在线演示的播放效果。",
            "startMs": 0,
            "endMs": 5750
          },
          {
            "id": "s-p1-voice-c2",
            "text": "每一页都以 PDF 原页作为背景。",
            "startMs": 5750,
            "endMs": 10000
          },
          {
            "id": "s-p1-voice-c3",
            "text": "字幕按句显示，右下角的数字人随讲稿表现在讲。",
            "startMs": 10000,
            "endMs": 15500
          }
        ],
        "timing": "estimated"
      },
      "slot": "pdf-page.narration"
    },
    "s-p2": {
      "id": "s-p2",
      "semantic": "section",
      "data": {
        "title": "第 2 页"
      },
      "children": [
        "s-p2-voice"
      ]
    },
    "s-p2-voice": {
      "id": "s-p2-voice",
      "semantic": "narration",
      "data": {
        "transcript": "翻页时有转场动画。按方向键或点击下一页即可跳转。拖动进度条，画面和字幕会立即对应到那一刻。",
        "cues": [
          {
            "id": "s-p2-voice-c1",
            "text": "翻页时有转场动画。",
            "startMs": 0,
            "endMs": 2250
          },
          {
            "id": "s-p2-voice-c2",
            "text": "按方向键或点击下一页即可跳转。",
            "startMs": 2250,
            "endMs": 6000
          },
          {
            "id": "s-p2-voice-c3",
            "text": "拖动进度条，画面和字幕会立即对应到那一刻。",
            "startMs": 6000,
            "endMs": 11250
          }
        ],
        "timing": "estimated"
      },
      "slot": "pdf-page.narration"
    },
    "s-p3": {
      "id": "s-p3",
      "semantic": "section",
      "data": {
        "title": "第 3 页"
      },
      "children": [
        "s-p3-voice"
      ]
    },
    "s-p3-voice": {
      "id": "s-p3-voice",
      "semantic": "narration",
      "data": {
        "transcript": "切换到编辑模式，下方会出现时间线面板。选中一页即可修改讲稿。点击配音，会逐句合成语音，并按实际时长对齐字幕。",
        "cues": [
          {
            "id": "s-p3-voice-c1",
            "text": "切换到编辑模式，下方会出现时间线面板。",
            "startMs": 0,
            "endMs": 4750
          },
          {
            "id": "s-p3-voice-c2",
            "text": "选中一页即可修改讲稿。",
            "startMs": 4750,
            "endMs": 7500
          },
          {
            "id": "s-p3-voice-c3",
            "text": "点击配音，会逐句合成语音，并按实际时长对齐字幕。",
            "startMs": 7500,
            "endMs": 13500
          }
        ],
        "timing": "estimated"
      },
      "slot": "pdf-page.narration"
    },
    "s-p4": {
      "id": "s-p4",
      "semantic": "section",
      "data": {
        "title": "第 4 页"
      },
      "children": [
        "s-p4-voice"
      ]
    },
    "s-p4-voice": {
      "id": "s-p4-voice",
      "semantic": "narration",
      "data": {
        "transcript": "以上就是示例演示的全部内容。导入你自己的课件，就能得到同样的演示。",
        "cues": [
          {
            "id": "s-p4-voice-c1",
            "text": "以上就是示例演示的全部内容。",
            "startMs": 0,
            "endMs": 3500
          },
          {
            "id": "s-p4-voice-c2",
            "text": "导入你自己的课件，就能得到同样的演示。",
            "startMs": 3500,
            "endMs": 8250
          }
        ],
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
      "width": 1080,
      "height": 1920
    },
    "pages": [
      {
        "id": "s-pg-cover",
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
            "id": "s-pg-cover-l0",
            "name": "背景",
            "nodes": [
              {
                "id": "s-pg-cover-rain",
                "widget": "rain-glass",
                "props": {
                  "src": "/assets/images/cover/cover-3.webp",
                  "rain": 0.6,
                  "fog": "#14181b"
                },
                "frame": {
                  "x": 0,
                  "y": 0,
                  "w": 1080,
                  "h": 1920
                }
              }
            ]
          },
          {
            "id": "s-pg-cover-l1",
            "name": "标题",
            "nodes": [
              {
                "id": "s-pg-cover-title",
                "widget": "text",
                "bind": "s-title",
                "style": {
                  "font": "heading",
                  "size": 96,
                  "color": "#ffffff",
                  "align": "center"
                },
                "frame": {
                  "x": 80,
                  "y": 720,
                  "w": 920,
                  "h": 260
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
                "id": "s-pg-cover-subtitle",
                "widget": "text",
                "bind": "s-subtitle",
                "style": {
                  "size": 44,
                  "color": "#cbd5e1",
                  "align": "center"
                },
                "frame": {
                  "x": 80,
                  "y": 1000,
                  "w": 920,
                  "h": 200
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
        "id": "s-pg-intro",
        "background": {
          "kind": "color",
          "color": "#ffffff"
        },
        "duration": {
          "mode": "narration"
        },
        "narration": "s-intro-voice",
        "transition": {
          "preset": "push",
          "durationMs": 600,
          "params": {
            "direction": "left"
          }
        },
        "layers": [
          {
            "id": "s-pg-intro-l1",
            "name": "内容",
            "nodes": [
              {
                "id": "s-pg-intro-image",
                "widget": "image",
                "bind": "s-intro-image",
                "style": {
                  "radius": 24
                },
                "frame": {
                  "x": 80,
                  "y": 160,
                  "w": 920,
                  "h": 620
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
                "id": "s-pg-intro-text",
                "widget": "text",
                "bind": "s-intro-text",
                "style": {
                  "size": 44,
                  "color": "#0f172a"
                },
                "frame": {
                  "x": 80,
                  "y": 860,
                  "w": 920,
                  "h": 480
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
            "id": "s-pg-intro-caption",
            "name": "字幕",
            "nodes": [
              {
                "id": "s-pg-intro-cap",
                "widget": "caption",
                "bind": "s-intro-voice",
                "frame": {
                  "x": 60,
                  "y": 1640,
                  "w": 960,
                  "h": 220
                }
              }
            ]
          }
        ]
      },
      {
        "id": "s-pg-3d-boxes",
        "source": "s-3d-boxes",
        "background": {
          "kind": "color",
          "color": "#0b1020"
        },
        "duration": {
          "mode": "narration"
        },
        "narration": "s-3d-boxes-voice",
        "transition": {
          "preset": "fade",
          "durationMs": 400
        },
        "layers": [
          {
            "id": "s-pg-3d-boxes-l1",
            "name": "场景",
            "nodes": [
              {
                "id": "s-pg-3d-boxes-scene",
                "widget": "three-scene",
                "props": {
                  "preset": "boxes"
                },
                "frame": {
                  "x": 0,
                  "y": 320,
                  "w": 1080,
                  "h": 1240
                },
                "motion": {
                  "enter": {
                    "preset": "fade-in",
                    "start": 0,
                    "durationMs": 600
                  }
                }
              },
              {
                "id": "s-pg-3d-boxes-title",
                "widget": "text",
                "bind": "s-3d-boxes-title",
                "style": {
                  "font": "heading",
                  "size": 72,
                  "color": "#ffffff",
                  "align": "center"
                },
                "frame": {
                  "x": 80,
                  "y": 140,
                  "w": 920,
                  "h": 160
                },
                "motion": {
                  "enter": {
                    "preset": "fly-in",
                    "start": 0,
                    "durationMs": 600,
                    "params": {
                      "direction": "up"
                    }
                  }
                }
              }
            ]
          },
          {
            "id": "s-pg-3d-boxes-caption",
            "name": "字幕",
            "nodes": [
              {
                "id": "s-pg-3d-boxes-cap",
                "widget": "caption",
                "bind": "s-3d-boxes-voice",
                "frame": {
                  "x": 60,
                  "y": 1640,
                  "w": 960,
                  "h": 220
                }
              }
            ]
          }
        ]
      },
      {
        "id": "s-pg-3d-birds",
        "source": "s-3d-birds",
        "background": {
          "kind": "color",
          "color": "#0b1020"
        },
        "duration": {
          "mode": "narration"
        },
        "narration": "s-3d-birds-voice",
        "transition": {
          "preset": "fade",
          "durationMs": 400
        },
        "layers": [
          {
            "id": "s-pg-3d-birds-l1",
            "name": "场景",
            "nodes": [
              {
                "id": "s-pg-3d-birds-scene",
                "widget": "three-scene",
                "props": {
                  "preset": "birds",
                  "models": [
                    "/assets/models/glb/stork.glb",
                    "/assets/models/glb/parrot.glb",
                    "/assets/models/glb/flamingo.glb"
                  ]
                },
                "frame": {
                  "x": 0,
                  "y": 320,
                  "w": 1080,
                  "h": 1240
                },
                "motion": {
                  "enter": {
                    "preset": "fade-in",
                    "start": 0,
                    "durationMs": 600
                  }
                }
              },
              {
                "id": "s-pg-3d-birds-title",
                "widget": "text",
                "bind": "s-3d-birds-title",
                "style": {
                  "font": "heading",
                  "size": 72,
                  "color": "#ffffff",
                  "align": "center"
                },
                "frame": {
                  "x": 80,
                  "y": 140,
                  "w": 920,
                  "h": 160
                },
                "motion": {
                  "enter": {
                    "preset": "fly-in",
                    "start": 0,
                    "durationMs": 600,
                    "params": {
                      "direction": "up"
                    }
                  }
                }
              }
            ]
          },
          {
            "id": "s-pg-3d-birds-caption",
            "name": "字幕",
            "nodes": [
              {
                "id": "s-pg-3d-birds-cap",
                "widget": "caption",
                "bind": "s-3d-birds-voice",
                "frame": {
                  "x": 60,
                  "y": 1640,
                  "w": 960,
                  "h": 220
                }
              }
            ]
          }
        ]
      },
      {
        "id": "s-pg-gallery",
        "source": "s-gallery",
        "background": {
          "kind": "color",
          "color": "#f8fafc"
        },
        "duration": {
          "mode": "narration"
        },
        "narration": "s-gallery-voice",
        "transition": {
          "preset": "fade",
          "durationMs": 400
        },
        "layers": [
          {
            "id": "s-pg-gallery-l1",
            "name": "图集",
            "nodes": [
              {
                "id": "s-pg-gallery-title",
                "widget": "text",
                "bind": "s-gallery-title",
                "style": {
                  "font": "heading",
                  "size": 72,
                  "color": "#0f172a",
                  "align": "center"
                },
                "frame": {
                  "x": 80,
                  "y": 140,
                  "w": 920,
                  "h": 160
                },
                "motion": {
                  "enter": {
                    "preset": "fly-in",
                    "start": 0,
                    "durationMs": 600,
                    "params": {
                      "direction": "up"
                    }
                  }
                }
              },
              {
                "id": "s-pg-gallery-gallery",
                "widget": "lightbox-grid",
                "bind": "s-gallery-images",
                "frame": {
                  "x": 80,
                  "y": 360,
                  "w": 920,
                  "h": 960
                },
                "motion": {
                  "enter": {
                    "preset": "zoom-in",
                    "start": 200,
                    "durationMs": 600
                  }
                }
              }
            ]
          },
          {
            "id": "s-pg-gallery-caption",
            "name": "字幕",
            "nodes": [
              {
                "id": "s-pg-gallery-cap",
                "widget": "caption",
                "bind": "s-gallery-voice",
                "frame": {
                  "x": 60,
                  "y": 1640,
                  "w": 960,
                  "h": 220
                }
              }
            ]
          }
        ]
      },
      {
        "id": "s-pg-1",
        "source": "s-p1",
        "background": {
          "kind": "pdf-page",
          "bind": "s-pdf",
          "page": 1
        },
        "duration": {
          "mode": "narration"
        },
        "narration": "s-p1-voice",
        "transition": {
          "preset": "fade",
          "durationMs": 400
        },
        "layers": [
          {
            "id": "s-pg-1-caption",
            "name": "字幕",
            "nodes": [
              {
                "id": "s-pg-1-cap",
                "widget": "caption",
                "bind": "s-p1-voice",
                "frame": {
                  "x": 60,
                  "y": 1640,
                  "w": 960,
                  "h": 220
                }
              }
            ]
          }
        ]
      },
      {
        "id": "s-pg-2",
        "source": "s-p2",
        "background": {
          "kind": "pdf-page",
          "bind": "s-pdf",
          "page": 2
        },
        "duration": {
          "mode": "narration"
        },
        "narration": "s-p2-voice",
        "transition": {
          "preset": "fade",
          "durationMs": 400
        },
        "layers": [
          {
            "id": "s-pg-2-caption",
            "name": "字幕",
            "nodes": [
              {
                "id": "s-pg-2-cap",
                "widget": "caption",
                "bind": "s-p2-voice",
                "frame": {
                  "x": 60,
                  "y": 1640,
                  "w": 960,
                  "h": 220
                }
              }
            ]
          }
        ]
      },
      {
        "id": "s-pg-3",
        "source": "s-p3",
        "background": {
          "kind": "pdf-page",
          "bind": "s-pdf",
          "page": 3
        },
        "duration": {
          "mode": "narration"
        },
        "narration": "s-p3-voice",
        "transition": {
          "preset": "fade",
          "durationMs": 400
        },
        "layers": [
          {
            "id": "s-pg-3-caption",
            "name": "字幕",
            "nodes": [
              {
                "id": "s-pg-3-cap",
                "widget": "caption",
                "bind": "s-p3-voice",
                "frame": {
                  "x": 60,
                  "y": 1640,
                  "w": 960,
                  "h": 220
                }
              }
            ]
          }
        ]
      },
      {
        "id": "s-pg-4",
        "source": "s-p4",
        "background": {
          "kind": "pdf-page",
          "bind": "s-pdf",
          "page": 4
        },
        "duration": {
          "mode": "narration"
        },
        "narration": "s-p4-voice",
        "transition": {
          "preset": "fade",
          "durationMs": 400
        },
        "layers": [
          {
            "id": "s-pg-4-caption",
            "name": "字幕",
            "nodes": [
              {
                "id": "s-pg-4-cap",
                "widget": "caption",
                "bind": "s-p4-voice",
                "frame": {
                  "x": 60,
                  "y": 1640,
                  "w": 960,
                  "h": 220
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
              "x": 760,
              "y": 1340,
              "w": 260,
              "h": 260
            }
          }
        ]
      }
    ]
  }
}
```
