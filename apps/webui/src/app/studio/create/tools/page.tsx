/**
 * 创作-工具箱
 * logo(已用) / OCR(真) / 用户画像(真) / 天气(真) / 会议记录(敬请期待) / 热点跟踪(敬请期待)
 *
 * @author AaronZZH & Kiro
 */

"use client"

import {
  Box,
  CheckSquare,
  Cloud,
  FileText,
  Mic,
  PenSquare,
  QrCode,
  TrendingUp
} from "lucide-react"
import { EntryCard } from "@/components/studio"

interface Tool {
  key: string
  title: string
  desc: string
  icon: React.FC<{ className?: string }>
  href?: string
  soon?: boolean
  tone: "violet" | "cyan" | "emerald" | "amber" | "rose"
}

const TOOLS: Tool[] = [
  {
    key: "draw",
    title: "无限画布",
    desc: "自由绘图、流程图、头脑风暴",
    icon: PenSquare,
    href: "/studio/create/draw",
    tone: "emerald"
  },
  // {
  //   key: "logo",
  //   title: "Logo 生成",
  //   desc: "品牌 Logo / 头像 / Banner 快速生成",
  //   icon: ImageIcon,
  //   href: "/studio/create?mode=image&preset=logo",
  //   tone: "violet"
  // },
  {
    key: "ocr",
    title: "图片文字提取",
    desc: "上传图片，AI 提取文字内容",
    icon: FileText,
    href: "/studio/create/tools/ocr",
    tone: "cyan"
  },
  {
    key: "weather",
    title: "实时天气",
    desc: "查询城市天气，内容创作参考",
    icon: Cloud,
    href: "/studio/create/tools/weather",
    tone: "amber"
  },
  {
    key: "qrcode",
    title: "二维码生成",
    desc: "本地生成二维码，支持自定义风格与贴图下载",
    icon: QrCode,
    href: "/studio/create/tools/qrcode",
    tone: "violet"
  },
  {
    key: "todo",
    title: "待办清单",
    desc: "记录创作灵感与任务，随手勾选完成",
    icon: CheckSquare,
    href: "/studio/create/tools/todo",
    tone: "emerald"
  },
  {
    key: "scene3d",
    title: "3D 场景",
    desc: "对话控制 3D 机器人，查看部件、材质与供应商关系",
    icon: Box,
    href: "/studio/create/tools/scene3d",
    tone: "violet"
  },
  {
    key: "meeting",
    title: "会议记录",
    desc: "录音转文字 + 会议摘要生成",
    icon: Mic,
    href: "/studio/create/tools/meeting",
    tone: "rose"
  },
  {
    key: "trending",
    title: "热点跟踪",
    desc: "精选热榜 + 内容借势建议",
    icon: TrendingUp,
    href: "/studio/create/tools/hot",
    tone: "cyan"
  }
  // {
  //   key: "model3d",
  //   title: "3D 模型生成",
  //   desc: "文字描述一键生成 3D 模型",
  //   icon: Layers,
  //   href: "/studio/create?mode=model-3d",
  //   tone: "violet"
  // }
]

export default function StudioCreateToolsPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <header className="space-y-2">
        <h1 className="font-semibold text-xl">工具箱</h1>
        <p className="text-muted-foreground text-sm">内置实用工具，提升内容创作效率</p>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.map((tool) => (
          <EntryCard
            key={tool.key}
            title={tool.title}
            desc={tool.desc}
            icon={tool.icon}
            tone={tool.tone}
            href={tool.href}
            soon={tool.soon}
          />
        ))}
      </div>
    </div>
  )
}
