import Link from "next/link"
import { COMPONENT_SECTIONS } from "../components/sections"

const EXAMPLES = [
  {
    category: "组件",
    items: COMPONENT_SECTIONS.map((s) => ({ title: s.title, href: s.href, desc: s.description }))
  },
  {
    category: "Three.js",
    items: [
      { title: "基础 Box + Birds", href: "/examples/threejs", desc: "R3F 基础几何体与粒子鸟群" },
      { title: "多视口场景", href: "/examples/threejs/demo", desc: "Logo / Dog / Duck 多视口" },
      {
        title: "Fiber 原理",
        href: "/examples/threejs/fiber",
        desc: "原生 Three.js 与 R3F 开发方式对比 + 原理演示"
      },
      { title: "MeshLine", href: "/examples/threejs/meshline", desc: "MeshLine 描边效果" },
      {
        title: "粒子",
        href: "/examples/threejs/particles",
        desc: "R3F 粒子背景 + Bloom，2500 粒子波浪场"
      },
      {
        title: "高清材质",
        href: "/examples/threejs/assets",
        desc: "GLTF 模型 + HDR 环境光，视频纹理 + Bloom 后处理"
      },
      {
        title: "全球视图",
        href: "/examples/threejs/globe",
        desc: "3D 地球 + 航线弧线 + 日夜切换"
      }
    ]
  },
  {
    category: "工具",
    items: [
      {
        title: "数据表格",
        href: "/examples/data-table",
        desc: "TanStack Table 排序筛选 + 万行虚拟滚动"
      },
      { title: "拖拽看板", href: "/examples/kanban", desc: "dnd-kit 列内排序与跨列拖拽" },
      {
        title: "代码编辑器",
        href: "/examples/code-editor",
        desc: "Monaco 多语言高亮、格式化与差异对比"
      },
      {
        title: "命令面板",
        href: "/examples/command-palette",
        desc: "cmdk 弹窗与内嵌面板，Ctrl/⌘ + K 唤起"
      }
    ]
  },
  {
    category: "画布",
    items: [
      { title: "流程图", href: "/examples/react-flow", desc: "React Flow 节点、连线、小地图" },
      { title: "无限画布", href: "/examples/canvas", desc: "tldraw 无限缩放平移与绘制工具" }
    ]
  },
  {
    category: "UI / 样式",
    items: [
      { title: "Dashboard", href: "/examples/dashboard", desc: "仪表盘预设布局（只读·模拟数据）" },
      { title: "Banking", href: "/examples/banking", desc: "shadcn + ECharts 复刻 banking 仪表盘" },
      { title: "Style Showcase", href: "/examples/style-showcase", desc: "组件库样式展示" },
      { title: "Tech Style", href: "/examples/tech-style", desc: "科技感 UI 风格" },
      { title: "Lottie 动画", href: "/examples/lottie", desc: "Lottie 图标与动画" },
      {
        title: "图片优化",
        href: "/examples/next-image",
        desc: "next/image 尺寸、fill、priority、模糊占位与自定义 loader"
      }
    ]
  },
  {
    category: "表单 / 数据",
    items: [
      { title: "表单示例", href: "/examples/form", desc: "RHF + Zod 表单验证" },
      { title: "GraphQL", href: "/examples/graphql", desc: "GraphQL 查询与订阅" },
      {
        title: "React Query",
        href: "/examples/react-query",
        desc: "TanStack Query 缓存、变更失效与乐观更新"
      },
      {
        title: "Next.js 特性",
        href: "/examples/nextjs-features",
        desc: "Server Actions / 流式渲染"
      }
    ]
  },
  {
    category: "AI / 实时",
    items: [
      {
        title: "Realtime Conversation",
        href: "/examples/realtime-conversation",
        desc: "通用多模态实时交互"
      },
      { title: "Assistant UI", href: "/examples/assistant-ui", desc: "AI 对话组件集成" },
      { title: "语音识别 ASR", href: "/examples/asr", desc: "实时语音转文字" },
      { title: "OCR 文字识别", href: "/examples/ocr", desc: "Qwen-OCR 多任务文字提取" }
    ]
  },
  {
    category: "状态管理",
    items: [
      { title: "Zustand 综合", href: "/examples/zustand", desc: "Zustand + R3F 场景联动" },
      { title: "PDF 预览", href: "/examples/pdf", desc: "PDF.js 文档预览" },
      { title: "国际化 i18n", href: "/examples/i18n", desc: "next-intl 多语言切换" }
    ]
  },
  {
    category: "支付",
    items: [
      {
        title: "扫码支付",
        href: "/examples/qr-pay",
        desc: "微信/支付宝二维码支付，渠道切换 + 状态轮询"
      }
    ]
  }
]

export default function ExamplesPage() {
  return (
    <div className="mx-auto max-w-5xl p-8">
      <h1 className="mb-2 font-bold text-3xl">示例库</h1>
      <div className="space-y-10">
        {EXAMPLES.map((group) => (
          <section key={group.category}>
            <h2 className="mb-4 font-semibold text-lg">{group.category}</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              {group.items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-lg border bg-card p-4 transition-colors hover:bg-accent"
                >
                  <div className="font-medium text-sm">{item.title}</div>
                  <div className="mt-1 text-muted-foreground text-xs">{item.desc}</div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
