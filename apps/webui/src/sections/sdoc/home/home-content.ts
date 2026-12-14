/**
 * 智能文档落地页内容：一句话介绍与各段标题、说明、要点与概念图（概念图先用本地图占位）。
 *
 * @author AaronZZH & Kiro
 */

import { sdocMedia } from "@/features/sdoc/media"

export interface HomeSectionContent {
  key: string
  /** 页码点提示 */
  label: string
  eyebrow: string
  title: string
  description: string
  points: string[]
  image: string
}

export const HOME_HERO = {
  title: "打造自己的记忆宫殿",
  subtitle: "打造新一代人机交互及知识载体，让知识像神经元一样自动连接、激活、生长",
  slogan: "让每个人可以自由学习与创新！",
  video: sdocMedia("/video/bg-1.mp4"),
  poster: sdocMedia("/video/poster-1.jpg"),
  primary: { label: "进入数字座舱", href: "/sdoc" },
  secondary: "了解更多"
}

export const HOME_SECTIONS: HomeSectionContent[] = [
  {
    key: "features",
    label: "核心能力",
    eyebrow: "一切皆文档",
    title: "一份文档，多种视图",
    description:
      "内容只存一处，分页、大纲、导图、表格、时间线随时切换；组件按语义自动组装，改一处处处更新。",
    points: ["多视图实时切换", "语义组件自动组装", "版本、双向链接与子文档组合"],
    image: "/sdoc/home/features.svg"
  },
  {
    key: "assistant",
    label: "对话生成",
    eyebrow: "对话生成式交互",
    title: "说出意图，界面与内容随之生成",
    description:
      "助理按场景与目的选择模板、视图与组件，生成内容与知识；修改以差异提案呈现，确认后才生效。",
    points: ["界面、内容、知识三类生成", "差异预览，确认生效", "@ 引用文档与智能体作为上下文"],
    image: "/sdoc/home/assistant.svg"
  },
  {
    key: "knowledge-map",
    label: "知识地图",
    eyebrow: "知识地图",
    title: "把零散知识连成一张网",
    description:
      "自动抽取知识点与关系，跨学科关联；以任一知识点为中心逐层展开，每一步只看最相关的那几项。",
    points: ["自动抽取与关联", "多层次、多角度视图", "学习路径与复习提醒"],
    image: "/sdoc/home/knowledge-map.svg"
  },
  {
    key: "virtual-space",
    label: "虚拟空间",
    eyebrow: "虚拟空间",
    title: "在空间里记忆与学习",
    description:
      "把知识点放进记忆宫殿、虚拟自习室与三维场景，按位置记忆；未来可延伸到 AR 与元宇宙。",
    points: ["记忆宫殿与自习室", "三维与沉浸式视图", "时空属性贯穿文档"],
    image: "/sdoc/home/virtual-space.svg"
  },
  {
    key: "apps",
    label: "智能应用",
    eyebrow: "智能应用",
    title: "一套文档，装上不同的应用",
    description:
      "课程、智能日记、复习备考、演示动画、视频剪辑……应用由模板、插件与视图组成，挂载到你的文档上即可使用。",
    points: ["导入 PDF / PPT 生成讲解课件", "碎片收集自动排版日记", "一键生成演示视频"],
    image: "/sdoc/home/apps.svg"
  }
]

export const HOME_CLOSING = {
  title: "从一句话开始",
  subtitle: "打开数字座舱，和助理一起把想法变成知识，把知识变成作品",
  primary: { label: "进入数字座舱", href: "/sdoc" }
}
