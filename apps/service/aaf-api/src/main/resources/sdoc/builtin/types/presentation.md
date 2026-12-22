---
uid: 0193f000-0000-7000-8000-00000000f008
shortCode: t-presentation
kind: type
typeName: 类型
title: 演示
icon: shapes
summary: 一份可播放的分页演示：内容层是章节、PDF、文字与讲稿配音单元，视图层 layouts.paged 是分页数据（页、图层、节点、时间与动效），如导入的 PDF 课件
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 演示

一份可播放的分页演示：内容层是章节、PDF、文字与讲稿配音单元，视图层 layouts.paged 是分页数据（页、图层、节点、时间与动效），如导入的 PDF 课件

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "演示",
  "baseKind": "document",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "root": {
        "type": "string",
        "description": "根单元 ID"
      },
      "units": {
        "type": "object",
        "propertyNames": {
          "type": "string"
        },
        "additionalProperties": {
          "type": "object",
          "properties": {
            "id": {
              "type": "string"
            },
            "semantic": {
              "type": "string",
              "description": "语义类型，如 section、pdf、text、narration"
            },
            "data": {
              "type": "object",
              "propertyNames": {
                "type": "string"
              },
              "additionalProperties": {}
            },
            "children": {
              "type": "array",
              "items": {
                "type": "string"
              }
            },
            "slot": {
              "description": "来自模板的哪个槽",
              "type": "string"
            }
          },
          "required": [
            "id",
            "semantic",
            "data"
          ]
        }
      },
      "relations": {
        "default": [],
        "type": "array",
        "items": {
          "type": "object",
          "propertyNames": {
            "type": "string"
          },
          "additionalProperties": {}
        }
      }
    },
    "required": [
      "root",
      "units"
    ]
  },
  "views": [
    "paged",
    "outline",
    "video",
    "text",
    "source"
  ],
  "layoutsSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "paged": {
        "type": "object",
        "properties": {
          "design": {
            "type": "object",
            "properties": {
              "width": {
                "type": "integer",
                "minimum": 320,
                "maximum": 3840
              },
              "height": {
                "type": "integer",
                "minimum": 320,
                "maximum": 3840
              }
            },
            "required": [
              "width",
              "height"
            ],
            "description": "设计尺寸：标准为 16:9（1920×1080）或 9:16（1080×1920），导入 PDF 时可跟随 PDF 页面比例；创建后不可改"
          },
          "pages": {
            "minItems": 1,
            "maxItems": 100,
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "id": {
                  "type": "string"
                },
                "source": {
                  "description": "本页呈现的页单元（section）",
                  "type": "string"
                },
                "background": {
                  "oneOf": [
                    {
                      "type": "object",
                      "properties": {
                        "kind": {
                          "type": "string",
                          "const": "color"
                        },
                        "color": {
                          "type": "string"
                        }
                      },
                      "required": [
                        "kind",
                        "color"
                      ]
                    },
                    {
                      "type": "object",
                      "properties": {
                        "kind": {
                          "type": "string",
                          "const": "image"
                        },
                        "bind": {
                          "type": "string"
                        },
                        "fit": {
                          "type": "string",
                          "enum": [
                            "contain",
                            "cover"
                          ]
                        }
                      },
                      "required": [
                        "kind",
                        "bind",
                        "fit"
                      ]
                    },
                    {
                      "type": "object",
                      "properties": {
                        "kind": {
                          "type": "string",
                          "const": "pdf-page"
                        },
                        "bind": {
                          "type": "string"
                        },
                        "page": {
                          "type": "integer",
                          "exclusiveMinimum": 0,
                          "maximum": 9007199254740991
                        }
                      },
                      "required": [
                        "kind",
                        "bind",
                        "page"
                      ]
                    }
                  ]
                },
                "duration": {
                  "oneOf": [
                    {
                      "type": "object",
                      "properties": {
                        "mode": {
                          "type": "string",
                          "const": "narration"
                        }
                      },
                      "required": [
                        "mode"
                      ]
                    },
                    {
                      "type": "object",
                      "properties": {
                        "mode": {
                          "type": "string",
                          "const": "manual"
                        },
                        "ms": {
                          "type": "number",
                          "exclusiveMinimum": 0
                        }
                      },
                      "required": [
                        "mode",
                        "ms"
                      ]
                    }
                  ]
                },
                "narration": {
                  "description": "本页配音单元",
                  "type": "string"
                },
                "transition": {
                  "type": "object",
                  "properties": {
                    "preset": {
                      "type": "string",
                      "enum": [
                        "none",
                        "fade",
                        "push",
                        "zoom"
                      ]
                    },
                    "durationMs": {
                      "type": "number",
                      "minimum": 0
                    },
                    "params": {
                      "type": "object",
                      "properties": {
                        "direction": {
                          "type": "string",
                          "enum": [
                            "left",
                            "right",
                            "up",
                            "down"
                          ]
                        }
                      }
                    }
                  },
                  "required": [
                    "preset",
                    "durationMs"
                  ]
                },
                "layers": {
                  "type": "array",
                  "items": {
                    "type": "object",
                    "properties": {
                      "id": {
                        "type": "string"
                      },
                      "name": {
                        "type": "string"
                      },
                      "hidden": {
                        "type": "boolean"
                      },
                      "nodes": {
                        "maxItems": 80,
                        "type": "array",
                        "items": {
                          "type": "object",
                          "properties": {
                            "id": {
                              "type": "string"
                            },
                            "widget": {
                              "type": "string",
                              "description": "组件键，如 text、image、pdf-page、caption、avatar"
                            },
                            "bind": {
                              "description": "绑定的内容单元；缺省为视图装饰",
                              "type": "string"
                            },
                            "props": {
                              "type": "object",
                              "propertyNames": {
                                "type": "string"
                              },
                              "additionalProperties": {}
                            },
                            "style": {
                              "type": "object",
                              "properties": {
                                "font": {
                                  "type": "string",
                                  "enum": [
                                    "heading",
                                    "body"
                                  ]
                                },
                                "size": {
                                  "type": "number",
                                  "exclusiveMinimum": 0
                                },
                                "weight": {
                                  "anyOf": [
                                    {
                                      "type": "number",
                                      "const": 400
                                    },
                                    {
                                      "type": "number",
                                      "const": 600
                                    },
                                    {
                                      "type": "number",
                                      "const": 700
                                    }
                                  ]
                                },
                                "color": {
                                  "type": "string"
                                },
                                "align": {
                                  "type": "string",
                                  "enum": [
                                    "left",
                                    "center",
                                    "right"
                                  ]
                                },
                                "radius": {
                                  "type": "number",
                                  "minimum": 0
                                },
                                "opacity": {
                                  "type": "number",
                                  "minimum": 0,
                                  "maximum": 1
                                }
                              }
                            },
                            "frame": {
                              "type": "object",
                              "properties": {
                                "x": {
                                  "type": "number"
                                },
                                "y": {
                                  "type": "number"
                                },
                                "w": {
                                  "type": "number"
                                },
                                "h": {
                                  "type": "number"
                                }
                              },
                              "required": [
                                "x",
                                "y",
                                "w",
                                "h"
                              ]
                            },
                            "timing": {
                              "type": "object",
                              "properties": {
                                "start": {
                                  "type": "number",
                                  "minimum": 0
                                },
                                "end": {
                                  "type": "number"
                                }
                              },
                              "required": [
                                "start"
                              ]
                            },
                            "motion": {
                              "type": "object",
                              "properties": {
                                "enter": {
                                  "type": "object",
                                  "properties": {
                                    "preset": {
                                      "type": "string",
                                      "enum": [
                                        "fade-in",
                                        "fly-in",
                                        "zoom-in",
                                        "wipe-in"
                                      ]
                                    },
                                    "start": {
                                      "default": 0,
                                      "type": "number",
                                      "minimum": 0
                                    },
                                    "durationMs": {
                                      "type": "number",
                                      "exclusiveMinimum": 0
                                    },
                                    "params": {
                                      "type": "object",
                                      "properties": {
                                        "direction": {
                                          "type": "string",
                                          "enum": [
                                            "left",
                                            "right",
                                            "up",
                                            "down"
                                          ]
                                        }
                                      }
                                    }
                                  },
                                  "required": [
                                    "preset",
                                    "durationMs"
                                  ]
                                },
                                "emphasis": {
                                  "type": "object",
                                  "properties": {
                                    "preset": {
                                      "type": "string",
                                      "enum": [
                                        "pulse",
                                        "grow"
                                      ]
                                    },
                                    "start": {
                                      "default": 0,
                                      "type": "number",
                                      "minimum": 0
                                    },
                                    "durationMs": {
                                      "type": "number",
                                      "exclusiveMinimum": 0
                                    },
                                    "params": {
                                      "type": "object",
                                      "properties": {
                                        "direction": {
                                          "type": "string",
                                          "enum": [
                                            "left",
                                            "right",
                                            "up",
                                            "down"
                                          ]
                                        }
                                      }
                                    }
                                  },
                                  "required": [
                                    "preset",
                                    "durationMs"
                                  ]
                                },
                                "exit": {
                                  "type": "object",
                                  "properties": {
                                    "preset": {
                                      "type": "string",
                                      "enum": [
                                        "fade-out",
                                        "fly-out"
                                      ]
                                    },
                                    "start": {
                                      "default": 0,
                                      "type": "number",
                                      "minimum": 0
                                    },
                                    "durationMs": {
                                      "type": "number",
                                      "exclusiveMinimum": 0
                                    },
                                    "params": {
                                      "type": "object",
                                      "properties": {
                                        "direction": {
                                          "type": "string",
                                          "enum": [
                                            "left",
                                            "right",
                                            "up",
                                            "down"
                                          ]
                                        }
                                      }
                                    }
                                  },
                                  "required": [
                                    "preset",
                                    "durationMs"
                                  ]
                                }
                              }
                            }
                          },
                          "required": [
                            "id",
                            "widget",
                            "frame"
                          ]
                        }
                      }
                    },
                    "required": [
                      "id",
                      "name",
                      "nodes"
                    ]
                  }
                }
              },
              "required": [
                "id",
                "background",
                "duration",
                "layers"
              ]
            }
          },
          "tracks": {
            "description": "视图级轨道：横跨全片，节点时间为全片时间",
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "id": {
                  "type": "string"
                },
                "name": {
                  "type": "string"
                },
                "hidden": {
                  "type": "boolean"
                },
                "nodes": {
                  "maxItems": 80,
                  "type": "array",
                  "items": {
                    "type": "object",
                    "properties": {
                      "id": {
                        "type": "string"
                      },
                      "widget": {
                        "type": "string",
                        "description": "组件键，如 text、image、pdf-page、caption、avatar"
                      },
                      "bind": {
                        "description": "绑定的内容单元；缺省为视图装饰",
                        "type": "string"
                      },
                      "props": {
                        "type": "object",
                        "propertyNames": {
                          "type": "string"
                        },
                        "additionalProperties": {}
                      },
                      "style": {
                        "type": "object",
                        "properties": {
                          "font": {
                            "type": "string",
                            "enum": [
                              "heading",
                              "body"
                            ]
                          },
                          "size": {
                            "type": "number",
                            "exclusiveMinimum": 0
                          },
                          "weight": {
                            "anyOf": [
                              {
                                "type": "number",
                                "const": 400
                              },
                              {
                                "type": "number",
                                "const": 600
                              },
                              {
                                "type": "number",
                                "const": 700
                              }
                            ]
                          },
                          "color": {
                            "type": "string"
                          },
                          "align": {
                            "type": "string",
                            "enum": [
                              "left",
                              "center",
                              "right"
                            ]
                          },
                          "radius": {
                            "type": "number",
                            "minimum": 0
                          },
                          "opacity": {
                            "type": "number",
                            "minimum": 0,
                            "maximum": 1
                          }
                        }
                      },
                      "frame": {
                        "type": "object",
                        "properties": {
                          "x": {
                            "type": "number"
                          },
                          "y": {
                            "type": "number"
                          },
                          "w": {
                            "type": "number"
                          },
                          "h": {
                            "type": "number"
                          }
                        },
                        "required": [
                          "x",
                          "y",
                          "w",
                          "h"
                        ]
                      },
                      "timing": {
                        "type": "object",
                        "properties": {
                          "start": {
                            "type": "number",
                            "minimum": 0
                          },
                          "end": {
                            "type": "number"
                          }
                        },
                        "required": [
                          "start"
                        ]
                      },
                      "motion": {
                        "type": "object",
                        "properties": {
                          "enter": {
                            "type": "object",
                            "properties": {
                              "preset": {
                                "type": "string",
                                "enum": [
                                  "fade-in",
                                  "fly-in",
                                  "zoom-in",
                                  "wipe-in"
                                ]
                              },
                              "start": {
                                "default": 0,
                                "type": "number",
                                "minimum": 0
                              },
                              "durationMs": {
                                "type": "number",
                                "exclusiveMinimum": 0
                              },
                              "params": {
                                "type": "object",
                                "properties": {
                                  "direction": {
                                    "type": "string",
                                    "enum": [
                                      "left",
                                      "right",
                                      "up",
                                      "down"
                                    ]
                                  }
                                }
                              }
                            },
                            "required": [
                              "preset",
                              "durationMs"
                            ]
                          },
                          "emphasis": {
                            "type": "object",
                            "properties": {
                              "preset": {
                                "type": "string",
                                "enum": [
                                  "pulse",
                                  "grow"
                                ]
                              },
                              "start": {
                                "default": 0,
                                "type": "number",
                                "minimum": 0
                              },
                              "durationMs": {
                                "type": "number",
                                "exclusiveMinimum": 0
                              },
                              "params": {
                                "type": "object",
                                "properties": {
                                  "direction": {
                                    "type": "string",
                                    "enum": [
                                      "left",
                                      "right",
                                      "up",
                                      "down"
                                    ]
                                  }
                                }
                              }
                            },
                            "required": [
                              "preset",
                              "durationMs"
                            ]
                          },
                          "exit": {
                            "type": "object",
                            "properties": {
                              "preset": {
                                "type": "string",
                                "enum": [
                                  "fade-out",
                                  "fly-out"
                                ]
                              },
                              "start": {
                                "default": 0,
                                "type": "number",
                                "minimum": 0
                              },
                              "durationMs": {
                                "type": "number",
                                "exclusiveMinimum": 0
                              },
                              "params": {
                                "type": "object",
                                "properties": {
                                  "direction": {
                                    "type": "string",
                                    "enum": [
                                      "left",
                                      "right",
                                      "up",
                                      "down"
                                    ]
                                  }
                                }
                              }
                            },
                            "required": [
                              "preset",
                              "durationMs"
                            ]
                          }
                        }
                      }
                    },
                    "required": [
                      "id",
                      "widget",
                      "frame"
                    ]
                  }
                }
              },
              "required": [
                "id",
                "name",
                "nodes"
              ]
            }
          }
        },
        "required": [
          "design",
          "pages"
        ]
      }
    },
    "required": [
      "paged"
    ]
  }
}
```
