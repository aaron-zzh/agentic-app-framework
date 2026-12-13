/**
 * 组件展示分组——/components 索引页与 /examples 总览页共用
 */

export interface ComponentSection {
  title: string
  href: string
  description: string
}

export const COMPONENT_SECTIONS: ComponentSection[] = [
  {
    title: "UI 基础组件",
    href: "/components/ui",
    description:
      "Button / Badge / Input / Select / Checkbox / Switch / Tabs / Tooltip / Progress / Skeleton"
  },
  {
    title: "表单组件",
    href: "/components/form",
    description:
      "Field / Form / FormView / Subtable / Signature / Money / Upload / Wizard / UnsavedGuard"
  },
  {
    title: "反馈组件",
    href: "/components/feedback",
    description: "Toast / Snackbar — 基于 sonner，支持 6 种位置、action 按钮、Promise"
  },
  {
    title: "编辑器",
    href: "/components/editor",
    description: "RichTextEditor（Lexical）— richField / chatter / minimal / document 四种 preset"
  },
  {
    title: "动画",
    href: "/components/animate",
    description: "AnimateBorder / MotionViewport / MotionContainer — framer-motion 动画组件"
  }
]
