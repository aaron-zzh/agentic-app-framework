"use client"

/**
 * 场景快捷操作（AAF-130 #13012）：按清单列出动画与表情按钮，直接操作场景 store，不经过对话。
 *
 * @example
 * <SceneQuickActions manifest={manifest} />
 *
 * @author AaronZZH & Kiro
 */

import { RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { SceneManifest } from "@/lib/api/rest/scene3d"
import { cn } from "@/lib/utils/index"
import { useSceneStore } from "./scene-store"

export interface SceneQuickActionsProps {
  manifest: SceneManifest
  className?: string
}

export function SceneQuickActions({ manifest, className }: SceneQuickActionsProps) {
  const animation = useSceneStore((s) => s.animation.key)
  const expression = useSceneStore((s) => s.expression)
  const store = useSceneStore.getState

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-muted-foreground text-xs">动画</span>
        {manifest.animations.map((a) => (
          <Button
            key={a.key}
            variant={animation === a.key ? "secondary" : "outline"}
            size="xs"
            onClick={() => store().playAnimation(a.key)}
          >
            {a.name}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-muted-foreground text-xs">表情</span>
        <Button
          variant={expression === null ? "secondary" : "outline"}
          size="xs"
          onClick={() => store().setExpression(null)}
        >
          默认
        </Button>
        {manifest.expressions.map((e) => (
          <Button
            key={e.key}
            variant={expression === e.key ? "secondary" : "outline"}
            size="xs"
            onClick={() => store().setExpression(e.key)}
          >
            {e.name}
          </Button>
        ))}
        <Button variant="ghost" size="xs" className="ml-auto" onClick={() => store().reset()}>
          <RotateCcw data-icon="inline-start" />
          重置
        </Button>
      </div>
    </div>
  )
}
