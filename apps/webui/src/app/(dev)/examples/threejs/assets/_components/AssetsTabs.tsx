/**
 * Three.js 高清材质标签页：GLTF 模型加载 + WebGL 视频纹理
 * @author AaronZZH & Kiro
 */

"use client"

import dynamic from "next/dynamic"
import { ExampleTabs } from "../../_components/ExampleTabs"

const GLTFScene = dynamic(() => import("./GLTFScene").then((m) => m.GLTFScene), {
  ssr: false
})
const VideoScene = dynamic(() => import("./VideoScene").then((m) => m.VideoScene), {
  ssr: false
})

export function AssetsTabs({ defaultTab }: { defaultTab?: string }) {
  return (
    <ExampleTabs
      defaultValue={defaultTab}
      tabs={[
        {
          value: "gltf",
          label: "GLTF 模型",
          content: (
            <div className="p-6">
              <h2 className="mb-2 font-bold text-xl">GLTF 模型加载</h2>
              <p className="mb-4 text-muted-foreground text-sm">
                GLTFLoader + HDR 环境光 + 动画播放 + 轨道控制。
              </p>
              <GLTFScene />
            </div>
          )
        },
        {
          value: "video",
          label: "视频纹理",
          content: (
            <div className="p-6">
              <h2 className="mb-2 font-bold text-xl">WebGL 视频纹理</h2>
              <p className="mb-4 text-muted-foreground text-sm">
                200 个方块贴上视频纹理，色相随时间旋转，周期性爆炸/复位。鼠标移动控制视角。
              </p>
              <VideoScene />
            </div>
          )
        }
      ]}
    />
  )
}
