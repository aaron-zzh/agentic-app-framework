/**
 * 知识库设置——分块策略、图谱社区配置，展示创建时记录的 Embedding 模型（只读）
 * @author AaronZZH & Kiro
 */

"use client"

import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { useUpdateKnowledgeBase } from "@/lib/api/rest/knowledge/knowledge"
import { notify } from "@/lib/notification"
import type {
  KnowledgeBase,
  KnowledgeChunkStrategy,
  KnowledgeCommunitySearchMode,
  UpdateKnowledgeBaseInput
} from "@/lib/types/knowledge"

const CHUNK_STRATEGIES = [
  { value: "auto", label: "自动（默认 800 字）" },
  { value: "semantic", label: "自定义大小" }
] as const satisfies readonly { value: KnowledgeChunkStrategy; label: string }[]

const COMMUNITY_SEARCH_MODES = [
  { value: "NONE", label: "关闭" },
  { value: "LOCAL", label: "局部" },
  { value: "DRIFT", label: "漂移（DRIFT）" }
] as const satisfies readonly { value: KnowledgeCommunitySearchMode; label: string }[]

function isCommunitySearchMode(value: string): value is KnowledgeCommunitySearchMode {
  return COMMUNITY_SEARCH_MODES.some((mode) => mode.value === value)
}

interface KnowledgeSettingsProps {
  knowledgeBase: KnowledgeBase
}

export function KnowledgeSettings({ knowledgeBase }: KnowledgeSettingsProps) {
  const [strategy, setStrategy] = useState(knowledgeBase.chunkStrategy)
  const [chunkSize, setChunkSize] = useState(knowledgeBase.chunkSize)
  const [chunkOverlap, setChunkOverlap] = useState(knowledgeBase.chunkOverlap)
  const [communityEnabled, setCommunityEnabled] = useState(knowledgeBase.communityEnabled)
  const [communitySearchMode, setCommunitySearchMode] = useState(
    knowledgeBase.communitySearchMode
  )
  const communityEnabledId = useId()

  const { mutate: update, isPending } = useUpdateKnowledgeBase()
  const isAuto = strategy === "auto"

  function handleSave() {
    const data: UpdateKnowledgeBaseInput = { chunkStrategy: strategy, chunkSize, chunkOverlap }
    // 社区字段仅所有者可改：只提交有变化的字段，非所有者不改社区配置时保存不受影响
    if (communityEnabled !== knowledgeBase.communityEnabled) {
      data.communityEnabled = communityEnabled
    }
    if (communitySearchMode !== knowledgeBase.communitySearchMode) {
      data.communitySearchMode = communitySearchMode
    }
    update({ id: knowledgeBase.id, data }, { onSuccess: () => notify.success("设置已保存") })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">分块与向量化设置</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* 分块策略 */}
        <div className="space-y-1">
          <Label>分块策略</Label>
          <Select
            value={strategy}
            onValueChange={(v) => v && setStrategy(v as KnowledgeChunkStrategy)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CHUNK_STRATEGIES.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-muted-foreground text-xs">
            先按文档章节拆分，再在章节内按段落与句末标点均衡切分；不同上级章节的内容不会进入同一块，同一上级下的短小节可能合并。
            {isAuto && "自动模式每块 800 字、重叠 50 字，下方块大小与重叠不生效。"}
          </p>
        </div>

        {/* 块大小 + 重叠 */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>块大小（字符数）</Label>
            <Input
              type="number"
              min={100}
              max={4000}
              step={100}
              value={chunkSize}
              disabled={isAuto}
              onChange={(e) => setChunkSize(Number(e.target.value))}
            />
          </div>
          <div className="space-y-1">
            <Label>重叠窗口（字符数）</Label>
            <Input
              type="number"
              min={0}
              max={500}
              step={50}
              value={chunkOverlap}
              disabled={isAuto}
              onChange={(e) => setChunkOverlap(Number(e.target.value))}
            />
          </div>
        </div>

        {/* Embedding 模型：全局唯一，创建时记录，只读 */}
        <div className="space-y-1">
          <Label>Embedding 模型（创建时记录，只读）</Label>
          <Input value={knowledgeBase.embeddingModel ?? "-"} readOnly disabled />
        </div>

        <Separator />

        {/* 图谱社区：仅知识库所有者可修改，后端校验 */}
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <Label htmlFor={communityEnabledId}>启用社区分层</Label>
              <p className="text-muted-foreground text-xs">
                在知识图谱上聚类实体社区并生成社区摘要，摘要费用计入知识库所有者；实体较少时自动跳过。仅知识库所有者可修改。
              </p>
            </div>
            <Switch
              id={communityEnabledId}
              checked={communityEnabled}
              onCheckedChange={setCommunityEnabled}
            />
          </div>
          <div className="space-y-1">
            <Label>社区检索模式</Label>
            <Select
              value={communitySearchMode}
              onValueChange={(v) => v && isCommunitySearchMode(v) && setCommunitySearchMode(v)}
              items={COMMUNITY_SEARCH_MODES}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COMMUNITY_SEARCH_MODES.map((mode) => (
                  <SelectItem key={mode.value} value={mode.value} label={mode.label}>
                    {mode.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              局部：为命中分块附加所属社区摘要；漂移：先匹配相关社区，再为社区内分块加权。未启用社区分层或社区尚未生成时不生效。
            </p>
          </div>
        </div>

        <Button onClick={handleSave} disabled={isPending}>
          {isPending ? "保存中..." : "保存设置"}
        </Button>
      </CardContent>
    </Card>
  )
}
