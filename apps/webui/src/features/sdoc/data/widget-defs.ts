/**
 * 语义组件定义文档（本地数据），格式见 docs/design/sdoc/cockpit.md「定义文档标准」：
 * - 基础语义组件（代码实现）：sense.container、sense.card（容器），sense.option-list、sense.value、sense.button（原子）；
 * - 由 DSL 定义的示例：sdoc.subject-picker，只用上面的基础组件组装。
 * 大屏版式与仪表盘业务组件尚未补定义文档。
 * 经 local-repo 成为 widget 种类、「组件」类型的文档，列在「设置」目录，可在画板「源码」视图中查看与修改。
 * 渲染实现仍由代码注册，文档只记渲染器键；props 由组件旁的 zod schema 生成 JSON Schema。后期存入数据库，经文档解析器读取。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import type { WidgetDefContent } from "../runtime/structure"
import { propsSchema } from "../sense-ui/core/schema"
import { semantic } from "../sense-ui/core/semantics"
import {
  avatarPropsSchema,
  captionPropsSchema,
  pagedImagePropsSchema,
  pagedPlayerPropsSchema,
  pagedTextPropsSchema,
  pdfPagePropsSchema
} from "../sense-ui/paged/paged-widgets.schema"
import { buttonPropsSchema } from "../sense-ui/widgets/button.schema"
import { cardPropsSchema } from "../sense-ui/widgets/card.schema"
import { cardFlipPropsSchema } from "../sense-ui/widgets/card-flip.schema"
import { cardStackPropsSchema } from "../sense-ui/widgets/card-stack.schema"
import { carouselCardsPropsSchema } from "../sense-ui/widgets/carousel-cards.schema"
import { containerPropsSchema } from "../sense-ui/widgets/container.schema"
import { emptyStatePropsSchema } from "../sense-ui/widgets/empty-state.schema"
import { lightboxGridPropsSchema } from "../sense-ui/widgets/lightbox-grid.schema"
import { optionItemSchema, optionListPropsSchema } from "../sense-ui/widgets/option-list.schema"
import { pullCordPropsSchema } from "../sense-ui/widgets/pull-cord.schema"
import { rainGlassPropsSchema } from "../sense-ui/widgets/rain-glass.schema"
import { threeScenePropsSchema } from "../sense-ui/widgets/three-scene.schema"
import { valuePropsSchema } from "../sense-ui/widgets/value.schema"
import type { SdocDocSummary } from "./fixtures"

/** 组件定义：文档元数据中会变的部分加内容；固定部分由 widgetDoc 补全 */
interface WidgetDefDoc {
  uid: string
  title: string
  description: string
  content: WidgetDefContent
}

/**
 * 学科选择卡片的属性：文档数据（学科列表）经 items 注入，组件内部用 /props/items 读取。
 * 由 DSL 定义的组件没有代码实现，属性 schema 仍以 zod 为源头生成。
 */
const subjectPickerProps = z.object({
  title: z.string().default("学科选择").describe("卡片标题"),
  items: z.array(optionItemSchema).meta({
    ...semantic("choice-list", "可选的学科：value 为值，label 为显示名；通常绑定文档内容层"),
    "x-fit": { minItems: 2, maxItems: 8 }
  }),
  valueLabel: z.string().default("当前学科").describe("选中值前的说明")
})

const WIDGET_DEFS: WidgetDefDoc[] = [
  {
    uid: "0193f000-0000-7000-8000-00000000e001",
    title: "容器",
    description:
      "画板与座舱各区域共同的基础组件：声明上下文并与外层容器连成上下文链，按链响应右击与长按，记录所在画板与文档作为指令目标；不带样式",
    content: {
      key: "sense.container",
      tier: "container",
      renderer: "SenseContainer",
      semantics: [],
      props: propsSchema(containerPropsSchema),
      // 容器不经 emit 发出动作；右击与长按是它自己处理的内建行为
      actions: {},
      behaviors: {
        contextmenu: "右击：按上下文链弹出环形工具菜单（sticky）；输入框内保留浏览器菜单",
        longpress: "长按约 0.45 秒：按上下文链弹出环形工具菜单（press）"
      },
      provides: {
        contexts: "上下文链：本容器的键加在外层容器的键之前",
        target: "指令目标：所在画板与文档，内层未声明时继承外层"
      }
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e003",
    title: "卡片",
    description: "带标题与徽标的卡片，子组件纵向排列",
    content: {
      key: "sense.card",
      tier: "container",
      renderer: "CardWidget",
      semantics: ["group"],
      instructions: "把同一主题的几项内容放在一起，用标题说明主题；子组件纵向排列",
      props: propsSchema(cardPropsSchema),
      actions: {}
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e004",
    title: "单选列表",
    description: "一组可点选的选项，点选发出 select；选项与选中值都由文档绑定，组件不持有状态",
    content: {
      key: "sense.option-list",
      tier: "atom",
      family: "数据",
      renderer: "OptionListWidget",
      semantics: ["choice-list"],
      instructions:
        "从 2～8 个选项中选一个；items 绑定选项列表数据，selected 绑定交互状态，select 写回同一状态",
      props: propsSchema(optionListPropsSchema),
      actions: {
        select: { description: "点选一项", value: "所选项的 value；再次点选已选项时为 null" }
      }
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e005",
    title: "数值",
    description: "一行「说明 + 值」，值为空时显示占位文字",
    content: {
      key: "sense.value",
      tier: "atom",
      family: "文本",
      renderer: "ValueWidget",
      semantics: ["quantity", "ratio", "text"],
      instructions: "显示一个数量、比例或短文本，label 说明含义并带单位；不用于列表或分布",
      props: propsSchema(valuePropsSchema),
      actions: {}
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e006",
    title: "按钮",
    description: "带可选图标的按钮，点击发出 press",
    content: {
      key: "sense.button",
      tier: "atom",
      family: "行动",
      renderer: "ButtonWidget",
      semantics: ["action"],
      instructions: "触发一次操作，press 绑定命令；label 用动词开头",
      props: propsSchema(buttonPropsSchema),
      actions: {
        press: { description: "点击" }
      }
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e007",
    title: "翻转卡片",
    description:
      "把条目列表展示为一组可拖动翻面的卡片：正面图标、标题、副标题，背面说明与打开按钮。改编自 Kokonut UI Card Flip（MIT）",
    content: {
      key: "sense.card-flip",
      tier: "atom",
      family: "数据",
      renderer: "CardFlipWidget",
      semantics: ["item-list"],
      instructions:
        "浏览 1～24 个条目，每项有标题与一句说明；适合类型、组件、应用这类概览；条目更多时用列表或分页",
      props: propsSchema(cardFlipPropsSchema),
      actions: {
        open: { description: "点击背面的「打开」", value: "条目引用的文档 uid" }
      }
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e008",
    title: "卡片堆",
    description:
      "把条目列表展示为一叠卡片：拖走或甩出顶部卡片换下一张，点开看详情与「打开」。改编自 Kokonut UI Card Stack（MIT）",
    content: {
      key: "sense.card-stack",
      tier: "atom",
      family: "数据",
      renderer: "CardStackWidget",
      semantics: ["item-list"],
      instructions:
        "逐张翻看 2～30 个条目，每项有标题、副标题与说明；适合模块、应用这类需要逐个了解的清单",
      props: propsSchema(cardStackPropsSchema),
      actions: {
        open: { description: "详情中点「打开」", value: "条目引用的文档 uid" }
      },
      behaviors: {
        throw: "拖走或甩出顶部卡片切换到下一张，左右按钮或方向键前后切换",
        details: "点顶部卡片打开详情，Esc 关闭"
      }
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e002",
    title: "学科选择",
    description:
      "完全由 DSL 定义的示例组件：卡片里一个单选列表、一个当前值与一个按钮。学科列表由使用方经 items 注入（通常绑定文档内容层），选中项是组件自己的交互状态",
    content: {
      key: "sdoc.subject-picker",
      tier: "composite",
      semantics: ["choice-list"],
      instructions: "带标题的卡片式单选：items 注入选项列表数据，组件自己管选中状态",
      props: propsSchema(subjectPickerProps),
      actions: {},
      // 组件树即实现：/props/… 读本组件收到的属性，/state/… 读写组件内部的交互状态
      tree: {
        widget: "sense.card",
        props: { title: { "@path": "/props/title" }, badge: "示例" },
        state: { subject: null },
        children: [
          {
            id: "subjects",
            widget: "sense.option-list",
            props: {
              items: { "@path": "/props/items" },
              selected: { "@path": "/state/subject" }
            },
            on: { select: { set: "/state/subject" } }
          },
          {
            id: "subject-value",
            widget: "sense.value",
            props: {
              label: { "@path": "/props/valueLabel" },
              empty: "未选择",
              value: { "@path": "/state/subject" }
            }
          },
          {
            id: "open-monitor",
            widget: "sense.button",
            props: { label: "开合监控区", icon: "panel-bottom" },
            on: { press: { command: "shell.panel" } }
          }
        ]
      },
      uses: ["sense.card", "sense.option-list", "sense.value", "sense.button"]
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e011",
    title: "拉绳开关",
    description:
      "吊灯下的拉绳：拉过一定长度切换一次，松手后晃回原位（移植自 Kokonut UI Pull Cord，MIT）；悬挂样式只有灯与绳，如画板全屏时的退出开关",
    content: {
      key: "sense.pull-cord",
      tier: "atom",
      family: "输入",
      renderer: "PullCord",
      semantics: ["boolean"],
      instructions: "一个开关；适合开灯、退出沉浸状态这类有趣味的切换，不适合表单中的普通开关",
      props: propsSchema(pullCordPropsSchema),
      actions: { change: { description: "切换", value: "切换后的状态" } }
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e012",
    title: "卡片轨道",
    description:
      "一排可甩动的卡片：松手按速度吸附到最近一张，两端回弹，滚动带纵深倾斜（移植自 Kokonut UI Carousel Cards，MIT）；如分页播放器底部的多页预览",
    content: {
      key: "sense.carousel-cards",
      tier: "composite",
      family: "数据",
      renderer: "CarouselCards",
      semantics: ["item-list"],
      instructions: "横向浏览并选择一组有封面的条目（页、图片、作品）；条目少于 3 个时用普通列表",
      props: propsSchema(carouselCardsPropsSchema),
      actions: { select: { description: "选中卡片", value: "卡片序号" } }
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e013",
    title: "空状态",
    description:
      "空白处的引导：虚线卡片叠着两张，悬停主按钮时卡片抬起；带新建与上传两个动作（移植自 Kokonut UI Empty State，MIT）；如空画板",
    content: {
      key: "sense.empty-state",
      tier: "composite",
      family: "反馈",
      renderer: "EmptyState",
      semantics: [],
      instructions: "区域还没有内容时说明并给出下一步；动作不超过两个，主动作放前",
      props: propsSchema(emptyStatePropsSchema),
      actions: {
        primary: { description: "主动作（如新建）" },
        secondary: { description: "次动作（如上传）" }
      }
    }
  }
]

/** 在线演示：分页视图的节点组件与分页播放器（见 docs/design/sdoc/presentation.md「组件」） */
const PRESENTATION_WIDGET_DEFS: WidgetDefDoc[] = [
  {
    uid: "0193f000-0000-7000-8000-00000000e101",
    title: "PDF 页",
    description: "用 pdf.js 把 PDF 的指定页等比画进框内；作页背景时为整页",
    content: {
      key: "sense.pdf-page",
      tier: "atom",
      family: "媒体",
      renderer: "PdfPageNode",
      semantics: ["pdf"],
      instructions: "呈现 PDF 原页；绑定 pdf 单元，page 指定页码",
      props: propsSchema(pdfPagePropsSchema),
      actions: {}
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e102",
    title: "文字",
    description: "标题或段落，按节点样式排版，不随时间重排",
    content: {
      key: "sense.text",
      tier: "atom",
      family: "文本",
      renderer: "TextNode",
      semantics: ["heading", "text"],
      props: propsSchema(pagedTextPropsSchema),
      actions: {}
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e103",
    title: "图片",
    description: "等比放入框内的图片",
    content: {
      key: "sense.image",
      tier: "atom",
      family: "媒体",
      renderer: "ImageNode",
      semantics: ["image"],
      props: propsSchema(pagedImagePropsSchema),
      actions: {}
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e104",
    title: "字幕",
    description: "按配音单元的句子时间显示当前句",
    content: {
      key: "sense.caption",
      tier: "atom",
      family: "媒体",
      renderer: "CaptionNode",
      semantics: ["narration"],
      props: propsSchema(captionPropsSchema),
      actions: {}
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e105",
    title: "数字人",
    description: "圆形的数字人画面：预览时为静态的形象头像；录制时由后端叠加数字人视频",
    content: {
      key: "sense.avatar",
      tier: "atom",
      family: "媒体",
      renderer: "AvatarNode",
      semantics: ["avatar"],
      props: propsSchema(avatarPropsSchema),
      actions: {}
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e107",
    title: "雨窗背景",
    description:
      "隔着下雨的玻璃看一张图：水滴聚拢流下、折射景物，拖动擦去雾气（移植自 Kokonut UI，MIT）；实时特效，录制时需换成按时间求值的版本",
    content: {
      key: "sense.rain-glass",
      tier: "atom",
      family: "背景",
      renderer: "RainGlass",
      semantics: [],
      instructions: "作页面或区域的背景，铺满父元素；src 为窗外的景（同源或带 CORS 的图片）",
      props: propsSchema(rainGlassPropsSchema),
      actions: {}
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e108",
    title: "三维场景",
    description:
      "用 React Three Fiber 渲染内置三维场景：旋转方块（悬停变色、点击放大）或飞鸟模型群（振翅动画），可拖动旋转视角；实时特效，录制时需换成按时间求值的版本",
    content: {
      key: "sense.three-scene",
      tier: "atom",
      family: "媒体",
      renderer: "ThreeScene",
      semantics: ["model"],
      instructions: "在框内呈现三维场景；preset 选内置场景，birds 需在 models 中给出模型地址",
      props: propsSchema(threeScenePropsSchema),
      actions: {}
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e109",
    title: "灯箱图集",
    description:
      "图片网格，点缩略图从格子飞出放大成全屏查看，左右切换，向下拖或 Esc 飞回（移植自 Kokonut UI Lightbox Grid，MIT）",
    content: {
      key: "sense.lightbox-grid",
      tier: "composite",
      family: "媒体",
      renderer: "LightboxGrid",
      semantics: ["image"],
      instructions: "呈现一组图片并可逐张放大查看；分页视图中绑定含 image 子单元的 section",
      props: propsSchema(lightboxGridPropsSchema),
      actions: {}
    }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000e106",
    title: "分页播放器",
    description: "分页视图的渲染器：按时间画页背景、节点、转场、字幕与视图级轨道，带播放控件",
    content: {
      key: "sense.paged-player",
      tier: "composite",
      renderer: "PagedPlayer",
      semantics: [],
      props: propsSchema(pagedPlayerPropsSchema),
      actions: {
        play: { description: "播放" },
        pause: { description: "暂停" },
        seek: { description: "跳到某一时刻", value: "全片时间（毫秒）" }
      }
    }
  }
]

/** 组件定义文档：元数据固定为 widget / 组件，内容为组件定义 */
function widgetDoc(def: WidgetDefDoc): SdocDocSummary {
  return {
    uid: def.uid,
    shortCode: `w-${def.content.key.replace(/^(sense|sdoc)\./, "")}`,
    title: def.title,
    kind: "widget",
    typeName: "组件",
    icon: "square",
    summary: def.description,
    tags: [],
    updatedAt: "2026-12-14T00:00:00Z",
    views: ["text", "source"],
    defaultView: "text",
    content: def.content
  }
}

/** 组件定义文档（完整文档） */
export const SDOC_WIDGET_DOCS: SdocDocSummary[] = [...WIDGET_DEFS, ...PRESENTATION_WIDGET_DEFS].map(
  widgetDoc
)
