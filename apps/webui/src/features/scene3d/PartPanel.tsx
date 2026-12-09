"use client"

/**
 * 部件面板（AAF-130 #13012）：部件树 + 选中部件卡片。
 *
 * 数据全部来自资产组装的场景清单（TanStack Query），选中/高亮/隐藏状态读写场景 store。
 * 卡片展示层级、材质、供应商、总成、替代件（旧版本标识 `{key}@{version}`）与驱动该部件的动画；
 * 业务属性未配置时显示"未配置"或不显示。
 *
 * @example
 * <PartPanel manifest={manifest} />
 *
 * @author AaronZZH & Kiro
 */

import { Crosshair, Eye, EyeOff, Highlighter } from "lucide-react"
import { useMemo } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import type { SceneManifest, ScenePart } from "@/lib/api/rest/scene3d"
import { cn } from "@/lib/utils/index"
import { useSceneStore } from "./scene-store"

interface TreeRow {
  part: ScenePart
  depth: number
}

/** 业务属性未在资产 scene_config 中配置（未导入演示配置）时的展示文案 */
const NOT_CONFIGURED = "未配置"

/** 按 parent 展开为带深度的有序行；顶层部件 parent 为 null，可有多个。 */
function flattenTree(parts: ScenePart[]): TreeRow[] {
  const children = new Map<string | null, ScenePart[]>()
  for (const part of parts) {
    const siblings = children.get(part.parent) ?? []
    siblings.push(part)
    children.set(part.parent, siblings)
  }
  const rows: TreeRow[] = []
  const visit = (parent: string | null, depth: number) => {
    for (const part of children.get(parent) ?? []) {
      rows.push({ part, depth })
      visit(part.key, depth + 1)
    }
  }
  visit(null, 0)
  return rows
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 text-xs">
      <span className="w-14 shrink-0 text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap gap-1">{children}</div>
    </div>
  )
}

function PartCard({ manifest, part }: { manifest: SceneManifest; part: ScenePart }) {
  const hidden = useSceneStore((s) => s.hidden.includes(part.key))
  const highlighted = useSceneStore((s) => s.highlighted.includes(part.key))
  const partName = (key: string) => manifest.parts.find((p) => p.key === key)?.name ?? key

  const parent = part.parent ? partName(part.parent) : "无（顶层部件）"
  const materials = part.materials.map(
    (key) => manifest.materials.find((m) => m.key === key) ?? { key, name: key, category: "" }
  )
  const supplier = manifest.suppliers.find((s) => s.key === part.supplier)
  const assembly = manifest.assemblies.find((a) => a.key === part.assembly)
  const drivenBy = manifest.animations.filter((a) => a.drivesParts.includes(part.key))
  const children = manifest.parts.filter((p) => p.parent === part.key)

  const store = useSceneStore.getState
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <p className="font-medium text-sm">{part.name}</p>
          <Badge variant="outline">{part.key}</Badge>
          {part.version ? <Badge variant="secondary">{part.version}</Badge> : null}
        </div>
        {part.description ? (
          <p className="text-muted-foreground text-xs leading-5">{part.description}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button variant="outline" size="xs" onClick={() => store().focus([part.key])}>
          <Crosshair data-icon="inline-start" />
          聚焦
        </Button>
        <Button
          variant="outline"
          size="xs"
          onClick={() => {
            // 多部件高亮时只切换当前部件，不清掉其他部件
            const current = store().highlighted
            store().highlight(
              highlighted ? current.filter((key) => key !== part.key) : [...current, part.key]
            )
          }}
        >
          <Highlighter data-icon="inline-start" />
          {highlighted ? "取消高亮" : "高亮"}
        </Button>
        <Button variant="outline" size="xs" onClick={() => store().setVisible([part.key], hidden)}>
          {hidden ? <Eye data-icon="inline-start" /> : <EyeOff data-icon="inline-start" />}
          {hidden ? "显示" : "隐藏"}
        </Button>
      </div>
      <Separator />
      <div className="flex flex-col gap-2">
        <InfoRow label="上级">{parent}</InfoRow>
        <InfoRow label="下级">
          {children.length > 0 ? children.map((c) => c.name).join("、") : "无"}
        </InfoRow>
        <InfoRow label="材质">
          {materials.map((m) => (
            <Badge key={m.key} variant="secondary">
              {m.name}
              {m.category ? ` · ${m.category}` : ""}
            </Badge>
          ))}
        </InfoRow>
        <InfoRow label="供应商">
          {supplier
            ? `${supplier.name ?? supplier.key}${supplier.region ? `（${supplier.region}）` : ""}`
            : (part.supplier ?? NOT_CONFIGURED)}
        </InfoRow>
        <InfoRow label="总成">
          {assembly
            ? `${assembly.name ?? assembly.key}：${assembly.parts.map(partName).join("、")}`
            : (part.assembly ?? NOT_CONFIGURED)}
        </InfoRow>
        <InfoRow label="替代件">
          {part.replaces.length > 0
            ? part.replaces.map((version) => (
                <Badge key={version} variant="outline">
                  {version}
                </Badge>
              ))
            : "无"}
        </InfoRow>
        <InfoRow label="驱动动画">
          {drivenBy.length > 0
            ? drivenBy.map((a) => (
                <Badge key={a.key} variant="secondary">
                  {a.name}
                </Badge>
              ))
            : "无"}
        </InfoRow>
      </div>
    </div>
  )
}

export interface PartPanelProps {
  manifest: SceneManifest
  className?: string
}

export function PartPanel({ manifest, className }: PartPanelProps) {
  const rows = useMemo(() => flattenTree(manifest.parts), [manifest.parts])
  const selected = useSceneStore((s) => s.selected)
  const highlighted = useSceneStore((s) => s.highlighted)
  const hidden = useSceneStore((s) => s.hidden)
  const selectedPart = manifest.parts.find((p) => p.key === selected)

  return (
    <div className={cn("flex min-h-0 flex-col gap-3", className)}>
      <ScrollArea className="min-h-0 flex-1">
        <ul className="flex flex-col gap-0.5 pr-2">
          {rows.map(({ part, depth }) => (
            <li key={part.key}>
              <Button
                variant={part.key === selected ? "secondary" : "ghost"}
                size="xs"
                className={cn(
                  "w-full justify-start",
                  hidden.includes(part.key) && "text-muted-foreground line-through"
                )}
                style={{ paddingLeft: `${8 + depth * 14}px` }}
                onClick={() => useSceneStore.getState().selectPart(part.key)}
              >
                <span className="truncate">{part.name}</span>
                <span className="truncate text-muted-foreground">{part.key}</span>
                {highlighted.includes(part.key) ? (
                  <Badge variant="outline" className="ml-auto">
                    高亮
                  </Badge>
                ) : null}
              </Button>
            </li>
          ))}
        </ul>
      </ScrollArea>
      <Separator />
      <div className="shrink-0">
        {selectedPart ? (
          <PartCard manifest={manifest} part={selectedPart} />
        ) : (
          <Empty className="p-4">
            <EmptyHeader>
              <EmptyTitle>未选中部件</EmptyTitle>
              <EmptyDescription>点击画布中的部件或部件树查看详情</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </div>
  )
}
