/**
 * 粒子背景示例：R3F WebGL + 可切换 Bloom 后处理
 * @author AaronZZH & Kiro
 */

"use client"

import dynamic from "next/dynamic"
import { useState } from "react"
import { Button } from "@/components/ui/button"

const ParticlesR3F = dynamic(
  () => import("@/components/three/ParticlesR3F").then((m) => m.ParticlesR3F),
  { ssr: false }
)

export function ParticlesDemo() {
  const [bloom, setBloom] = useState(false)

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center gap-3">
        <h2 className="font-bold text-xl">粒子背景（R3F WebGL）</h2>
        <Button
          size="sm"
          variant={bloom ? "default" : "outline"}
          onClick={() => setBloom((v) => !v)}
        >
          Bloom {bloom ? "ON" : "OFF"}
        </Button>
      </div>
      <div className="h-[480px] w-full overflow-hidden rounded-lg">
        <ParticlesR3F bloom={bloom} />
      </div>
    </div>
  )
}
