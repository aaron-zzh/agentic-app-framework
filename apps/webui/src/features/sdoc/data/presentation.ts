/**
 * 在线演示的内置文档（本地数据，设计见 docs/design/sdoc/presentation.md「应用的组成」）：
 * - 应用「在线演示」的组成（PRESENTATION_APP_DETAILS，并入 fixtures 的应用文档）；
 * - 演示模板：封面、PDF 页、图文三个版式，视图级轨道放数字人；
 * - 插件：导入、剪辑、录制；
 * - 视图定义：分页、大纲、视频（AAF-148，演示与文档共用）；
 * - 示例演示：封面 + 图文 + 两页三维渲染（旋转方块、飞鸟）+ 图集 + 示例 PDF（public/assets/docs/sample.pdf）4 页，每页一段讲稿。
 * 内置文档的单元、页、节点 ID 用可读的固定值（便于源码视图阅读）；用户文档的 ID 为 UUIDv7。
 * 同一类页由同一个版式函数生成，模板与示例共用，保证示例就是套用模板的结果。
 *
 * @author AaronZZH & Kiro
 */

import type { PluginContent, ViewDefContent } from "../runtime/content-schemas"
import type { AssetRef, ContentUnit } from "../sense-ui/core/model/content.schema"
import {
  type Layer,
  type Page,
  type PagedView,
  pagedViewSchema
} from "../sense-ui/core/model/paged-view.schema"
import { contentSchema } from "../sense-ui/core/schema"
import { estimateCues } from "../sense-ui/core/timeline/paged-timeline"
import type { SdocDocSummary } from "./fixtures"

const DEFINED_AT = "2026-12-14T00:00:00Z"

export const PRESENTATION_UIDS = {
  template: "0193f000-0000-7000-8000-0000000d1001",
  pluginImport: "0193f000-0000-7000-8000-0000000d1002",
  pluginClip: "0193f000-0000-7000-8000-0000000d1003",
  pluginRecord: "0193f000-0000-7000-8000-0000000d1004",
  viewPaged: "0193f000-0000-7000-8000-0000000d1005",
  viewOutline: "0193f000-0000-7000-8000-0000000d1006",
  sample: "0193f000-0000-7000-8000-0000000d1007",
  /** 通用视频视图（AAF-148），演示与文档共用 */
  viewVideo: "0193f000-0000-7000-8000-0000000d1009"
} as const

/** 应用「在线演示」除应用键外的组成 */
export const PRESENTATION_APP_DETAILS = {
  scope: { types: ["演示"] },
  views: ["paged", "outline"],
  defaultView: "paged",
  templates: [{ doc: PRESENTATION_UIDS.template, version: 1 }],
  plugins: [
    { doc: PRESENTATION_UIDS.pluginImport },
    { doc: PRESENTATION_UIDS.pluginClip },
    { doc: PRESENTATION_UIDS.pluginRecord }
  ],
  tools: ["doc.import", "presentation.play", "presentation.narrate", "presentation.record"],
  flow: ["import", "apply-template", "narrate"]
}

// ─── 版式：模板与示例共用 ───

type Design = PagedView["design"]

export const DESIGN_16_9: Design = { width: 1920, height: 1080 }
export const DESIGN_9_16: Design = { width: 1080, height: 1920 }

/** 舞台比例：标准（16:9 或 9:16）或跟随 PDF 页面 */
export type StageRatio = "standard" | "pdf"

/**
 * 按第一页尺寸取设计尺寸：横页宽 1920、竖页宽 1080；跟随 PDF 时高按页面比例算，取偶数（视频编码要求）。
 * 封面、图文版式只按标准尺寸排，跟随 PDF 只用于导入（PDF 页 + 字幕 + 数字人）。
 */
export function designFor(pageSize: { width: number; height: number }, ratio: StageRatio): Design {
  const tall = pageSize.height > pageSize.width
  if (ratio === "standard") return tall ? DESIGN_9_16 : DESIGN_16_9
  const width = tall ? 1080 : 1920
  const height = Math.round((width * pageSize.height) / pageSize.width / 2) * 2
  return { width, height: Math.min(Math.max(height, 320), 3840) }
}

function portrait(design: Design) {
  return design.height > design.width
}

/** 字幕位置：贴近页面底边（字幕贴框的底边排），可在播放时拖动；按设计尺寸的底边与宽度定位 */
function captionFrame(design: Design) {
  return portrait(design)
    ? { x: 60, y: design.height - 280, w: design.width - 120, h: 220 }
    : { x: 160, y: design.height - 180, w: design.width - 320, h: 150 }
}

/** 数字人默认位置：右下角圆形，在字幕上方 */
export function avatarFrame(design: Design) {
  return portrait(design)
    ? { x: design.width - 320, y: design.height - 580, w: 260, h: 260 }
    : { x: design.width - 340, y: design.height - 520, w: 280, h: 280 }
}

const FADE = { preset: "fade" as const, durationMs: 400 }
/** 封面雨窗背后的景：站内图片（同源，WebGL 可读） */
const COVER_SCENE = "/assets/images/cover/cover-3.webp"

/** 版式「封面」：雨窗背景（擦得开的雾气玻璃），标题飞入，副标题延迟淡入；固定停留 4 秒 */
export function coverPage(
  id: string,
  ids: { title: string; subtitle: string },
  design: Design
): Page {
  const tall = portrait(design)
  return {
    id,
    background: { kind: "color", color: "#0f172a" },
    duration: { mode: "manual", ms: 4000 },
    transition: FADE,
    layers: [
      {
        id: `${id}-l0`,
        name: "背景",
        nodes: [
          {
            id: `${id}-rain`,
            widget: "rain-glass",
            frame: { x: 0, y: 0, w: design.width, h: design.height },
            props: { src: COVER_SCENE, rain: 0.6, fog: "#14181b" }
          }
        ]
      },
      {
        id: `${id}-l1`,
        name: "标题",
        nodes: [
          {
            id: `${id}-title`,
            widget: "text",
            bind: ids.title,
            frame: tall ? { x: 80, y: 720, w: 920, h: 260 } : { x: 160, y: 380, w: 1600, h: 180 },
            style: { font: "heading", size: tall ? 96 : 104, color: "#ffffff", align: "center" },
            motion: {
              enter: { preset: "fly-in", start: 0, durationMs: 700, params: { direction: "up" } }
            }
          },
          {
            id: `${id}-subtitle`,
            widget: "text",
            bind: ids.subtitle,
            frame: tall ? { x: 80, y: 1000, w: 920, h: 200 } : { x: 260, y: 600, w: 1400, h: 140 },
            style: { size: tall ? 44 : 48, color: "#cbd5e1", align: "center" },
            motion: { enter: { preset: "fade-in", start: 400, durationMs: 600 } }
          }
        ]
      }
    ]
  }
}

/** 版式「图文」：左图缩放进入，右文自左飞入；按讲稿时长 */
export function imageTextPage(
  id: string,
  ids: { image: string; text: string; narration: string },
  design: Design
): Page {
  const tall = portrait(design)
  return {
    id,
    background: { kind: "color", color: "#ffffff" },
    duration: { mode: "narration" },
    narration: ids.narration,
    transition: { preset: "push", durationMs: 600, params: { direction: "left" } },
    layers: [
      {
        id: `${id}-l1`,
        name: "内容",
        nodes: [
          {
            id: `${id}-image`,
            widget: "image",
            bind: ids.image,
            frame: tall ? { x: 80, y: 160, w: 920, h: 620 } : { x: 120, y: 160, w: 820, h: 620 },
            style: { radius: 24 },
            motion: { enter: { preset: "zoom-in", start: 0, durationMs: 700 } }
          },
          {
            id: `${id}-text`,
            widget: "text",
            bind: ids.text,
            frame: tall ? { x: 80, y: 860, w: 920, h: 480 } : { x: 1020, y: 200, w: 780, h: 600 },
            style: { size: 44, color: "#0f172a" },
            motion: {
              enter: {
                preset: "fly-in",
                start: 300,
                durationMs: 600,
                params: { direction: "right" }
              }
            }
          }
        ]
      },
      captionLayer(id, ids.narration, design)
    ]
  }
}

/** 版式「PDF 页」：背景是 PDF 的第 page 页；按讲稿时长 */
export function pdfPage(
  id: string,
  ids: { pdf: string; narration: string; source?: string },
  page: number
): Page {
  return {
    id,
    source: ids.source,
    background: { kind: "pdf-page", bind: ids.pdf, page },
    duration: { mode: "narration" },
    narration: ids.narration,
    transition: FADE,
    layers: []
  }
}

function captionLayer(pageId: string, narration: string, design: Design): Layer {
  return {
    id: `${pageId}-caption`,
    name: "字幕",
    nodes: [
      { id: `${pageId}-cap`, widget: "caption", bind: narration, frame: captionFrame(design) }
    ]
  }
}

/** PDF 页加上字幕图层 */
export function pdfPageWithCaption(
  id: string,
  ids: { pdf: string; narration: string; source?: string },
  page: number,
  design: Design
): Page {
  return { ...pdfPage(id, ids, page), layers: [captionLayer(id, ids.narration, design)] }
}

/** 版式「图片页」：背景是一张导入的图片（等比放入，留深色边），加字幕；按讲稿时长 */
export function imagePageWithCaption(
  id: string,
  ids: { image: string; narration: string; source?: string },
  design: Design
): Page {
  return {
    id,
    source: ids.source,
    background: { kind: "image", bind: ids.image, fit: "contain" },
    duration: { mode: "narration" },
    narration: ids.narration,
    transition: FADE,
    layers: [captionLayer(id, ids.narration, design)]
  }
}

/** 版式「标题页」：上方标题飞入，正文淡入；有配图时左图右文。用于 Markdown 的每一节；按讲稿时长 */
export function titledPage(
  id: string,
  ids: { title: string; text?: string; image?: string; narration: string; source?: string },
  design: Design
): Page {
  const tall = portrait(design)
  const w = design.width
  const nodes: Layer["nodes"] = [
    {
      id: `${id}-title`,
      widget: "text",
      bind: ids.title,
      frame: tall ? { x: 80, y: 120, w: w - 160, h: 200 } : { x: 120, y: 80, w: w - 240, h: 140 },
      style: { font: "heading", size: tall ? 64 : 72, color: "#0f172a" },
      motion: {
        enter: { preset: "fly-in", start: 0, durationMs: 600, params: { direction: "up" } }
      }
    }
  ]
  if (ids.image) {
    nodes.push({
      id: `${id}-image`,
      widget: "image",
      bind: ids.image,
      frame: tall ? { x: 80, y: 360, w: w - 160, h: 620 } : { x: 120, y: 260, w: 760, h: 560 },
      style: { radius: 24 },
      motion: { enter: { preset: "zoom-in", start: 200, durationMs: 600 } }
    })
  }
  if (ids.text) {
    nodes.push({
      id: `${id}-text`,
      widget: "text",
      bind: ids.text,
      frame: tall
        ? { x: 80, y: ids.image ? 1020 : 360, w: w - 160, h: ids.image ? 560 : 1220 }
        : ids.image
          ? { x: 940, y: 260, w: w - 1060, h: 600 }
          : { x: 120, y: 260, w: w - 240, h: 600 },
      style: { size: 40, color: "#1e293b" },
      motion: { enter: { preset: "fade-in", start: 300, durationMs: 600 } }
    })
  }
  return {
    id,
    source: ids.source,
    background: { kind: "color", color: "#ffffff" },
    duration: { mode: "narration" },
    narration: ids.narration,
    transition: FADE,
    layers: [{ id: `${id}-l1`, name: "内容", nodes }, captionLayer(id, ids.narration, design)]
  }
}

/** 版式「三维页」：深色背景，上方标题，下方三维场景（sense.three-scene）可拖动旋转；加字幕，按讲稿时长 */
export function scenePage(
  id: string,
  ids: { title: string; narration: string; source?: string },
  scene: Record<string, unknown>,
  design: Design
): Page {
  const tall = portrait(design)
  const w = design.width
  return {
    id,
    source: ids.source,
    background: { kind: "color", color: "#0b1020" },
    duration: { mode: "narration" },
    narration: ids.narration,
    transition: FADE,
    layers: [
      {
        id: `${id}-l1`,
        name: "场景",
        nodes: [
          {
            id: `${id}-scene`,
            widget: "three-scene",
            props: scene,
            frame: tall ? { x: 0, y: 320, w, h: 1240 } : { x: 160, y: 200, w: w - 320, h: 700 },
            motion: { enter: { preset: "fade-in", start: 0, durationMs: 600 } }
          },
          {
            id: `${id}-title`,
            widget: "text",
            bind: ids.title,
            frame: tall
              ? { x: 80, y: 140, w: w - 160, h: 160 }
              : { x: 160, y: 60, w: w - 320, h: 120 },
            style: { font: "heading", size: tall ? 72 : 64, color: "#ffffff", align: "center" },
            motion: {
              enter: { preset: "fly-in", start: 0, durationMs: 600, params: { direction: "up" } }
            }
          }
        ]
      },
      captionLayer(id, ids.narration, design)
    ]
  }
}

/** 版式「图集页」：上方标题，下方灯箱图集（sense.lightbox-grid，绑定含图片的 section），点图放大查看；加字幕，按讲稿时长 */
export function galleryPage(
  id: string,
  ids: { title: string; gallery: string; narration: string; source?: string },
  design: Design
): Page {
  const tall = portrait(design)
  const w = design.width
  return {
    id,
    source: ids.source,
    background: { kind: "color", color: "#f8fafc" },
    duration: { mode: "narration" },
    narration: ids.narration,
    transition: FADE,
    layers: [
      {
        id: `${id}-l1`,
        name: "图集",
        nodes: [
          {
            id: `${id}-title`,
            widget: "text",
            bind: ids.title,
            frame: tall
              ? { x: 80, y: 140, w: w - 160, h: 160 }
              : { x: 160, y: 60, w: w - 320, h: 120 },
            style: { font: "heading", size: tall ? 72 : 64, color: "#0f172a", align: "center" },
            motion: {
              enter: { preset: "fly-in", start: 0, durationMs: 600, params: { direction: "up" } }
            }
          },
          {
            id: `${id}-gallery`,
            widget: "lightbox-grid",
            bind: ids.gallery,
            frame: tall
              ? { x: 80, y: 360, w: w - 160, h: 960 }
              : { x: (w - 780) / 2, y: 200, w: 780, h: 780 },
            motion: { enter: { preset: "zoom-in", start: 200, durationMs: 600 } }
          }
        ]
      },
      captionLayer(id, ids.narration, design)
    ]
  }
}

/** 视图级轨道：数字人 */
export function avatarTrack(design: Design): Layer {
  return {
    id: "track-avatar",
    name: "数字人",
    nodes: [
      { id: "avatar", widget: "avatar", props: { shape: "circle" }, frame: avatarFrame(design) }
    ]
  }
}

// ─── 单元 ───

const SAMPLE_PDF: AssetRef = {
  source: "static",
  id: "/assets/docs/sample.pdf",
  hint: { mediaType: "document" }
}
/** 三维示例的飞鸟模型（站点静态资源）：鹳、鹦鹉、火烈鸟 */
const BIRD_MODELS = ["stork", "parrot", "flamingo"].map((bird) => `/assets/models/glb/${bird}.glb`)

/** 图集示例的图片（站点静态资源） */
const GALLERY_IMAGES = [2, 3, 4, 6, 7, 9].map((n) => ({
  path: `/assets/images/cover/cover-${n}.webp`,
  alt: `封面图 ${n}`
}))

/** 示例 PDF 4 页都是 A4 竖页 */
const SAMPLE_PDF_SIZES = Array.from({ length: 4 }, () => ({ width: 595, height: 842 }))

function unit(
  id: string,
  semantic: string,
  data: Record<string, unknown>,
  extra?: Partial<ContentUnit>
) {
  return { id, semantic, data, ...extra }
}

function narration(id: string, transcript: string, slot?: string) {
  return unit(
    id,
    "narration",
    { transcript, cues: estimateCues(transcript, id), timing: "estimated" },
    slot ? { slot } : undefined
  )
}

// ─── 演示模板 ───

const TEMPLATE_UNITS = [
  unit(
    "t-root",
    "section",
    { title: "演示" },
    {
      children: [
        "t-cover-title",
        "t-cover-subtitle",
        "t-it-image",
        "t-it-text",
        "t-it-voice",
        "t-pdf",
        "t-pdf-voice"
      ]
    }
  ),
  unit("t-cover-title", "heading", { text: "标题", level: 1 }, { slot: "cover.title" }),
  unit(
    "t-cover-subtitle",
    "text",
    { paragraphs: [{ text: "副标题" }] },
    { slot: "cover.subtitle" }
  ),
  unit(
    "t-it-image",
    "image",
    {
      asset: {
        source: "static",
        id: "/assets/images/cover/cover-3.webp",
        hint: { mediaType: "image" }
      }
    },
    { slot: "image-text.image" }
  ),
  unit("t-it-text", "text", { paragraphs: [{ text: "正文" }] }, { slot: "image-text.text" }),
  narration("t-it-voice", "", "image-text.narration"),
  unit(
    "t-pdf",
    "pdf",
    { asset: SAMPLE_PDF, pageCount: 4, pageSizes: SAMPLE_PDF_SIZES },
    { slot: "pdf" }
  ),
  narration("t-pdf-voice", "", "pdf-page.narration")
]

const TEMPLATE_VIEW: PagedView = {
  design: DESIGN_16_9,
  pages: [
    coverPage(
      "layout-cover",
      { title: "t-cover-title", subtitle: "t-cover-subtitle" },
      DESIGN_16_9
    ),
    imageTextPage(
      "layout-image-text",
      { image: "t-it-image", text: "t-it-text", narration: "t-it-voice" },
      DESIGN_16_9
    ),
    pdfPageWithCaption(
      "layout-pdf-page",
      { pdf: "t-pdf", narration: "t-pdf-voice" },
      1,
      DESIGN_16_9
    )
  ],
  tracks: [avatarTrack(DESIGN_16_9)]
}

function byId<T extends { id: string }>(items: T[]): Record<string, T> {
  return Object.fromEntries(items.map((item) => [item.id, item]))
}

export const PRESENTATION_TEMPLATE_DOC: SdocDocSummary = {
  uid: PRESENTATION_UIDS.template,
  shortCode: "tpl-presentation",
  title: "演示模板",
  kind: "template",
  typeName: "演示模板",
  icon: "layout-template",
  summary:
    "在线演示的版式：封面（标题飞入、副标题淡入）、图文（左图缩放、右文飞入）、PDF 页（PDF 原页作背景加字幕）；视图级轨道放数字人，默认淡化转场。由版式函数生成，导入与新建时套用",
  tags: [],
  updatedAt: DEFINED_AT,
  views: ["paged", "text", "source"],
  defaultView: "paged",
  content: { root: "t-root", units: byId(TEMPLATE_UNITS), relations: [] },
  layouts: { paged: TEMPLATE_VIEW },
  // 模板库：套用后新建一份演示，三个版式各一页
  meta: {
    purpose: "可播放的分页演示：封面、图文、PDF 页三个版式，讲稿配音与数字人讲解",
    category: "presentation",
    cover: "/assets/images/cover/cover-3.webp",
    creates: {
      title: "未命名演示",
      kind: "document",
      typeName: "演示",
      icon: "presentation",
      views: ["paged", "outline", "text", "source"],
      defaultView: "paged"
    }
  }
}

// ─── 示例演示 ───

const SAMPLE_TRANSCRIPTS = [
  "这是一份示例文档，用来演示在线演示的播放效果。每一页都以 PDF 原页作为背景。字幕按句显示，右下角的数字人随讲稿表现在讲。",
  "翻页时有转场动画。按方向键或点击下一页即可跳转。拖动进度条，画面和字幕会立即对应到那一刻。",
  "切换到编辑模式，下方会出现时间线面板。选中一页即可修改讲稿。点击配音，会逐句合成语音，并按实际时长对齐字幕。",
  "以上就是示例演示的全部内容。导入你自己的课件，就能得到同样的演示。"
]

const SAMPLE_PAGES = SAMPLE_TRANSCRIPTS.map((transcript, i) => ({
  page: i + 1,
  section: `s-p${i + 1}`,
  voice: `s-p${i + 1}-voice`,
  transcript
}))

const SAMPLE_UNITS = [
  unit(
    "s-root",
    "section",
    { title: "示例演示" },
    {
      children: [
        "s-cover",
        "s-intro",
        "s-3d-boxes",
        "s-3d-birds",
        "s-gallery",
        "s-pdf",
        ...SAMPLE_PAGES.map((p) => p.section)
      ]
    }
  ),
  unit("s-cover", "section", { title: "封面" }, { children: ["s-title", "s-subtitle"] }),
  unit("s-title", "heading", { text: "示例演示", level: 1 }, { slot: "cover.title" }),
  unit(
    "s-subtitle",
    "text",
    { paragraphs: [{ text: "在线演示 · 导入课件、讲稿配音与数字人讲解" }] },
    { slot: "cover.subtitle" }
  ),
  unit(
    "s-intro",
    "section",
    { title: "关于在线演示" },
    { children: ["s-intro-image", "s-intro-text", "s-intro-voice"] }
  ),
  unit(
    "s-intro-image",
    "image",
    {
      asset: {
        source: "static",
        id: "/assets/images/cover/cover-3.webp",
        hint: { mediaType: "image" }
      },
      alt: "示意图"
    },
    { slot: "image-text.image" }
  ),
  unit(
    "s-intro-text",
    "text",
    {
      paragraphs: [
        { text: "在线演示把课件变成可播放的分页演示：" },
        { text: "换页动画与内容入场动效", level: 1 },
        { text: "讲稿按句生成字幕与配音", level: 1 },
        { text: "数字人讲解，录制成视频", level: 1 }
      ]
    },
    { slot: "image-text.text" }
  ),
  narration(
    "s-intro-voice",
    "在线演示把课件变成可播放的分页演示。图片和文字按设定的动效依次出现。接下来是两页三维渲染和一页图集，然后是示例 PDF 的四页。",
    "image-text.narration"
  ),
  unit(
    "s-3d-boxes",
    "section",
    { title: "三维渲染：旋转方块" },
    { children: ["s-3d-boxes-title", "s-3d-boxes-voice"] }
  ),
  unit("s-3d-boxes-title", "heading", { text: "三维渲染：旋转方块", level: 2 }),
  narration(
    "s-3d-boxes-voice",
    "页面里也可以放三维场景。四个方块一直在旋转。鼠标移上去会变色，点一下会放大。拖动画面可以换个角度看。"
  ),
  unit(
    "s-3d-birds",
    "section",
    { title: "三维渲染：飞鸟" },
    { children: ["s-3d-birds-title", "s-3d-birds-voice"] }
  ),
  unit("s-3d-birds-title", "heading", { text: "三维渲染：飞鸟", level: 2 }),
  narration(
    "s-3d-birds-voice",
    "这一页加载了三种鸟的模型。每只鸟都在播放振翅动画，并绕着中心飞。滚动鼠标可以拉近或拉远。"
  ),
  unit(
    "s-gallery",
    "section",
    { title: "图像渲染：灯箱图集" },
    { children: ["s-gallery-title", "s-gallery-images", "s-gallery-voice"] }
  ),
  unit("s-gallery-title", "heading", { text: "图像渲染：灯箱图集", level: 2 }),
  unit(
    "s-gallery-images",
    "section",
    { title: "图集" },
    { children: GALLERY_IMAGES.map((_, i) => `s-gallery-${i + 1}`) }
  ),
  ...GALLERY_IMAGES.map((image, i) =>
    unit(`s-gallery-${i + 1}`, "image", {
      asset: { source: "static", id: image.path, hint: { mediaType: "image" } },
      alt: image.alt
    })
  ),
  narration(
    "s-gallery-voice",
    "图片也可以排成图集。点任意一张，它会从格子里飞出来放大。左右切换图片，向下拖或按 Esc 就飞回原处。"
  ),
  unit(
    "s-pdf",
    "pdf",
    { asset: SAMPLE_PDF, pageCount: 4, pageSizes: SAMPLE_PDF_SIZES },
    { slot: "pdf" }
  ),
  ...SAMPLE_PAGES.flatMap((p) => [
    unit(p.section, "section", { title: `第 ${p.page} 页` }, { children: [p.voice] }),
    narration(p.voice, p.transcript, "pdf-page.narration")
  ])
]

const SAMPLE_VIEW: PagedView = pagedViewSchema.parse({
  design: DESIGN_9_16,
  pages: [
    coverPage("s-pg-cover", { title: "s-title", subtitle: "s-subtitle" }, DESIGN_9_16),
    imageTextPage(
      "s-pg-intro",
      { image: "s-intro-image", text: "s-intro-text", narration: "s-intro-voice" },
      DESIGN_9_16
    ),
    scenePage(
      "s-pg-3d-boxes",
      { title: "s-3d-boxes-title", narration: "s-3d-boxes-voice", source: "s-3d-boxes" },
      { preset: "boxes" },
      DESIGN_9_16
    ),
    scenePage(
      "s-pg-3d-birds",
      { title: "s-3d-birds-title", narration: "s-3d-birds-voice", source: "s-3d-birds" },
      { preset: "birds", models: BIRD_MODELS },
      DESIGN_9_16
    ),
    galleryPage(
      "s-pg-gallery",
      {
        title: "s-gallery-title",
        gallery: "s-gallery-images",
        narration: "s-gallery-voice",
        source: "s-gallery"
      },
      DESIGN_9_16
    ),
    ...SAMPLE_PAGES.map((p) =>
      pdfPageWithCaption(
        `s-pg-${p.page}`,
        { pdf: "s-pdf", narration: p.voice, source: p.section },
        p.page,
        DESIGN_9_16
      )
    )
  ],
  tracks: [avatarTrack(DESIGN_9_16)]
})

export const SAMPLE_PRESENTATION_DOC: SdocDocSummary = {
  uid: PRESENTATION_UIDS.sample,
  shortCode: "sample-presentation",
  title: "示例演示",
  kind: "document",
  typeName: "演示",
  icon: "presentation",
  summary:
    "在线演示的示例：封面、图文、两页三维渲染、一页图集与示例 PDF 4 页，每页一段讲稿，可直接播放与配音",
  tags: ["示例"],
  updatedAt: DEFINED_AT,
  views: ["paged", "outline", "text", "source"],
  defaultView: "paged",
  content: { root: "s-root", units: byId(SAMPLE_UNITS), relations: [] },
  layouts: { paged: SAMPLE_VIEW }
}

// ─── 插件 ───

function pluginDoc(
  uid: string,
  shortCode: string,
  title: string,
  summary: string,
  content: PluginContent
): SdocDocSummary {
  return {
    uid,
    shortCode,
    title,
    kind: "plugin",
    typeName: "插件",
    icon: "shapes",
    summary,
    tags: [],
    updatedAt: DEFINED_AT,
    views: ["text", "source"],
    defaultView: "text",
    content
  }
}

export const PRESENTATION_PLUGIN_DOCS: SdocDocSummary[] = [
  pluginDoc(
    PRESENTATION_UIDS.pluginImport,
    "p-import",
    "导入",
    "把 PDF、图片或 Markdown 导入为新文档或追加到已有文档：先上传为平台文件，再由后端异步解析、组装并保存",
    {
      key: "doc.import",
      modules: ["sdoc.presentation-import"],
      widgets: [],
      commands: ["doc.import"],
      importers: [
        { type: "t-presentation", formats: ["pdf", "image", "markdown"] },
        { type: "t-doc", formats: ["pdf", "image", "markdown"] }
      ],
      when: "always"
    }
  ),
  pluginDoc(
    PRESENTATION_UIDS.pluginClip,
    "p-clip",
    "剪辑",
    "监控区「剪辑」页签的时间线：编辑模式下调页时长与句间停顿、选中页或句在属性区改讲稿与配音；浏览模式下为页缩略图与播放控制",
    {
      key: "presentation.clip",
      modules: ["sdoc.presentation-timeline"],
      widgets: [],
      commands: ["presentation.set-transcript", "presentation.narrate"],
      when: "edit"
    }
  ),
  pluginDoc(
    PRESENTATION_UIDS.pluginRecord,
    "p-record",
    "导出视频",
    "把演示导出为讲解视频：后端逐帧渲染分页画面与字幕，混入配音并叠加数字人视频，合成 MP4",
    {
      key: "presentation.record",
      modules: ["sdoc.presentation-record"],
      widgets: ["sense.avatar"],
      commands: ["presentation.record"],
      when: "always"
    }
  )
]

// ─── 视图定义 ───

function viewDoc(
  uid: string,
  title: string,
  summary: string,
  content: ViewDefContent
): SdocDocSummary {
  return {
    uid,
    shortCode: `v-${content.key}`,
    title,
    kind: "widget",
    typeName: "视图",
    icon: "layout-template",
    summary,
    tags: [],
    updatedAt: DEFINED_AT,
    views: ["text", "source"],
    defaultView: "text",
    content
  }
}

export const PRESENTATION_VIEW_DOCS: SdocDocSummary[] = [
  viewDoc(
    PRESENTATION_UIDS.viewPaged,
    "分页视图",
    "编排视图：页 → 图层 → 节点，节点记位置、时间与动效；有时间线，可播放与逐帧渲染",
    {
      key: "paged",
      category: "composed",
      renderer: "sense.paged-player",
      timeline: true,
      widgets: [
        "sense.pdf-page",
        "sense.text",
        "sense.image",
        "sense.caption",
        "sense.avatar",
        "sense.rain-glass",
        "sense.three-scene",
        "sense.lightbox-grid"
      ],
      layoutSchema: contentSchema(pagedViewSchema),
      defaults: { design: DESIGN_16_9, transition: FADE },
      // 手势控制：向左挥下一页、向右挥上一页（按镜像画面的方向），张开手掌停一下切换播放与暂停
      gestures: {
        "swipe-left": "paged.next",
        "swipe-right": "paged.prev",
        "open-palm": "paged.toggle-play"
      }
    }
  ),
  viewDoc(
    PRESENTATION_UIDS.viewOutline,
    "大纲视图",
    "自动投影：按内容单元树列出章节与页，演示中显示每页讲稿的状态；不存布局",
    {
      key: "outline",
      category: "projected",
      renderer: "PresentationOutlineView",
      timeline: false,
      widgets: []
    }
  ),
  viewDoc(
    PRESENTATION_UIDS.viewVideo,
    "视频视图",
    "自动投影：播放文档里的视频（内容中的视频单元与演示导出的成片），播完接下一个，本文档播完切到系列中的下一份；舞台手势切视频，底部视频列表；不存布局",
    {
      key: "video",
      category: "projected",
      renderer: "VideoView",
      timeline: false,
      widgets: [],
      // 手势控制：向左挥下一个视频、向右挥上一个，张开手掌停一下切换播放与暂停
      gestures: {
        "swipe-left": "video.next",
        "swipe-right": "video.prev",
        "open-palm": "video.toggle-play"
      }
    }
  )
]

export const PRESENTATION_SYSTEM_DOCS: SdocDocSummary[] = [
  PRESENTATION_TEMPLATE_DOC,
  ...PRESENTATION_PLUGIN_DOCS,
  ...PRESENTATION_VIEW_DOCS
]
