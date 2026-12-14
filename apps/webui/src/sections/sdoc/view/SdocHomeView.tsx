/**
 * 智能文档落地页：全屏分页，首屏背景视频与一句话介绍，随后是核心能力、对话生成、
 * 知识地图、虚拟空间、智能应用与收尾段。配色使用 .theme-sdoc 主题色（用户未选主题色时）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { type FullPage, FullPagePager } from "@/components/common/FullPagePager"
import { useSdocBrandTheme } from "@/features/sdoc/use-sdoc-brand-theme"
import { HomeClosing } from "../home/HomeClosing"
import { HomeFeatureSection } from "../home/HomeFeatureSection"
import { HomeHero } from "../home/HomeHero"
import { HOME_SECTIONS } from "../home/home-content"

const PAGES: FullPage[] = [
  { key: "hero", label: "首页", render: ({ next }) => <HomeHero onMore={next} /> },
  ...HOME_SECTIONS.map(
    (section, i): FullPage => ({
      key: section.key,
      label: section.label,
      render: () => <HomeFeatureSection content={section} reverse={i % 2 === 1} />
    })
  ),
  { key: "closing", label: "开始", render: () => <HomeClosing /> }
]

export function SdocHomeView() {
  useSdocBrandTheme()
  return <FullPagePager pages={PAGES} className="bg-background text-foreground" />
}
